// @suite teamitemsio
// Team engine — the fix round after run 10 (P9h5 part A, slot S1): one name for „X“ and „X-e H“, comma labels, names cue; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the tenth run (2026-10-04) → P9h5 in two parts“,
 * Must 1 = SYS10-1, Must 2 = SYS10-3, and SYS10-15's names-cue part; „Real-run findings — tenth live run …“). Every fix must hold on
 * any lecture, so the pins are Statistik I's own lines (Schäfer, lecture 1, p23 and p26–p28) and statistics shapes.
 *   §1 `concept-head-names.ts`: „X“ and „X-e H“ are one name when X is a lower-case adjective and H a head noun of the list — never
 *      an upper-case noun („Varianz Analyse“), never another head; the page's „à Unabhängige Variable (UV)“ gives both names.
 *   §2 keys (`team-item-keys.ts › unitTermOwners`, `› keyOwnersOnPage`, `› reverseKey`, `team-item-page-forms.ts › pageAliases`): the unit „Kategoriale
 *      Variable“ owns the terms „kategorial“ (run 10's R5 died a homonym of its fact), a member's reverse key holds its twin names.
 *   §3 lists (`team-item-drafts.ts › setDraft`, `concept-keyed-grade.ts › gradeSet`): members inherit their reverse key's page forms —
 *      R11/R16's „Unabhängige Variable | Abhängige Variable“ 2/2, „Störvariable | AV“ not the list; „diskret/kontinuierlich“ as
 *      „diskrete/kontinuierliche Variable“ right, another list's „latente Variable“ an intrusion.
 *   §4 candidates (`team-item-acceptance.ts › judgeCandidates`): „Manifeste Variable“ beside the key „manifest“ is its own line
 *      (R7, R8), „Latente Variable“ still retires it; [P9h5 review, RULES-2] also under a cue without the head noun, which the
 *      unit's name gives.
 *   §2/§3 [P9h5 review, FID-2] the drafted keys and members graded: the twin form („Manifeste Variable“) leaves the cue's
 *      „Variable“ an echo, so „Variable manifest“, „Variable unabhängig | Variable abhängig“ stay right, the other list's twin wrong.
 *   §5 the settle (`concept-settle-members.ts › memberUnitsOf`, `› nestedTwinsOf`): „Kategoriale Variable“ is named after the
 *      member „kategorial“; the p28 member „abhängig: …“ and „Abhängige Variable: …“ (anchor „abhängig: …“) share one slot.
 *   §6 SYS10-3, comma labels (`concept-set-lines.ts › splitSetAnswer`, `gradeSet`): the box „Wundern, Raten, Fragen“ is one line.
 *   §7 SYS10-15, code's names cue (`team-item-drafts.ts › namesCueText`, `› namesCueDraft`): a singular title is quoted, a title
 *      naming its members gets no cue.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 one name · §2 keys · §3 lists · §4 candidates · §5 the settle · §6 comma labels · §7 code's names cue

import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import type { ItemFact, ItemSet } from "../src/lib/quiz/team-items-reads";
import type { ModuleLexicon, TermKey } from "../src/lib/concepts/concept-item-types";
import { adjectiveForm, headTwin, headWordsOf, pluralTitle, titleNamesMember, twinHeadOf, twinNamesOf } from "../src/lib/concepts/concept-head-names";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { gradeTerm, nearMiss } from "../src/lib/concepts/concept-match";
import { splitSetAnswer } from "../src/lib/concepts/concept-set-lines";
import { memberUnitsOf, nestedTwinsOf } from "../src/lib/concepts/concept-settle-members";
import { KERN_CORE } from "../src/lib/concepts/concept-kern-handover";
import { keyOwnersOnPage, reverseKey, unitTermOwners } from "../src/lib/team/team-item-keys";
import { pageAliases } from "../src/lib/team/team-item-page-forms";
import { namesCueDraft, namesCueText, quickDrafts, type DraftContext, type DraftUnit } from "../src/lib/team/team-item-drafts";
import { judgeCandidates } from "../src/lib/team/team-item-acceptance";
import { check, concept, ctxWith, cue, eq, fact, finish, quickInput, stored, targetsOf, term } from "./team-items-fixtures";

// §1 one name

/** Statistik I p26–p28 as the slides print them (the symbol-font arrow „à“ as extracted). */
const P26 = "VARIABLEN IN DER PSYCHOLOGIE\nMöglichkeiten der Ausprägungen von Variablen\n§ kategorial: mehrere Ausprägungen, die verschiedenen Kategorien\nentsprechen (Geschlecht, Schulabschluss, Musikgeschmack)\n§ diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von\nGeschwistern, Fehlern) à können gezählt werden\n§ kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher\nAusprägungen (Alter, Intelligenz, Temperatur) à müssen gemessen\nwerden";
const P27 = "VARIABLEN IN DER PSYCHOLOGIE\nZwei Möglichkeiten der Beobachtbarkeit von Variablen\n§ manifest: direkt messbar oder beobachtbar (Alter, Geschlecht, Herzfrequenz,\nSchulnoten, Einkommen)\n§ latent: nicht direkt messbar oder beobachtbar";
const P28 = "VARIABLEN IN DER PSYCHOLOGIE\nZwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei\nExperimenten)\n§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable\nerfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)\nà Unabhängige Variable (UV)\n§ abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A\nund B) oder beschreibt das interessierende Merkmal\nà Abhängige Variable (AV)";
const AUS = headWordsOf("Möglichkeiten der Ausprägungen von Variablen");

console.log("§1 one name (SYS10-1)");
check("an adjective before a noun: itself or with a German ending („kontinuierlich“ → „kontinuierliche“, „inter-individuell“ → „inter-individuelle“); a stem alone is none",
  adjectiveForm("kontinuierlich", "kontinuierliche") && adjectiveForm("inter-individuell", "inter-individuelle") && adjectiveForm("diskret", "diskreten")
  && adjectiveForm("diskret", "diskret") && !adjectiveForm("kategorial", "kategorien") && !adjectiveForm("unabhaengig", "abhaengige"));
check("„X“ ≈ „X-e H“ with H a head noun of the list in either number: „kategorial“ = „Kategoriale Variable“, „diskret“ = „diskrete Variablen“ under „… von Variablen“",
  headTwin("kategorial", "Kategoriale Variable", AUS) && headTwin("diskrete Variablen", "diskret", AUS) && headTwin("independent", "independent variable", headWordsOf("Types of variables")));
check("…never another head, an upper-case noun or a bare word with no list („Kategoriale Daten“, „Varianz Analyse“, „Cronbach Alpha“, „independent variable“ with no heads)",
  !headTwin("kategorial", "Kategoriale Daten", AUS) && !headTwin("Varianz", "Varianz Analyse", headWordsOf("Analyse")) && !headTwin("Cronbach", "Cronbach Alpha", headWordsOf("Alpha"))
  && !headTwin("independent", "independent variable", null) && headTwin("unabhängig", "Unabhängige Variable", null) && !headTwin("unabhängig", "Abhängige Variable", headWordsOf("Variable")));
check("[P9h5 review, FID-2] twinHeadOf: the head of an adjective key's „X-e H“ form; never of the label's own noun phrase, a capital label, a long form",
  twinHeadOf("dichotom", "Dichotome Variable") === "variable" && twinHeadOf("Abhängige Variable", "abhängig") === null && twinHeadOf("Dichotom", "Dichotome Variable") === null
  && twinHeadOf("dichotom", "binär") === null && twinHeadOf("dichotom", "Dichotome Merkmale der Variable") === null);
check("p28's lines give each member its twin and the acronym in brackets after it; never inside „Unabhängige“ for „abhängig“",
  eq(twinNamesOf("unabhängig", headWordsOf("Unabhängige und abhängige Variable"), [], [P28]).forms, ["Unabhängige Variable", "UV"])
  && eq(twinNamesOf("abhängig", headWordsOf("Unabhängige und abhängige Variable"), [], [P28]).forms, ["Abhängige Variable", "AV"])
  && eq(twinNamesOf("diskret", AUS, [], [P26]).forms, []), twinNamesOf("abhängig", headWordsOf("Unabhängige und abhängige Variable"), [], [P28]));

// §2 keys

const unit = (id: string, name: string, page: number): DraftUnit => ({ id, name, sourceId: "S1", pageFrom: page, pageTo: page });
const UNITS = [unit("C-aus", "Möglichkeiten der Ausprägungen von Variablen", 26), unit("C-kat", "Kategoriale Variable", 26), unit("C-dis", "Diskrete Variable", 26),
  unit("C-kon", "Kontinuierliche Variable", 26), unit("C-kd", "Kategoriale Daten", 26), unit("C-beo", "Möglichkeiten der Beobachtbarkeit von Variablen", 27),
  unit("C-man", "Manifeste Variable", 27), unit("C-lat", "Latente Variable", 27), unit("C-uvav", "Unabhängige und abhängige Variable", 28),
  unit("C-uv", "Unabhängige Variable", 28), unit("C-av", "Abhängige Variable", 28)];
const member = (id: string, conceptId: string, setId: string, pos: number, subject: string, value: string, page: number) =>
  fact(id, { conceptId, type: "classification", facet: "definition", setId, pos, subject, relation: ":", value, page, accept: [{ form: subject, origin: "key" }], anchor: `${subject}: ${value}` });
const KAT = member("F-kat", "C-aus", "S-aus", 1, "kategorial", "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", 26);
const DIS = member("F-dis", "C-aus", "S-aus", 2, "diskret", "endliche Anzahl möglicher Ausprägungen", 26);
const KON = member("F-kon", "C-aus", "S-aus", 3, "kontinuierlich", "prinzipiell unendliche Anzahl möglicher Ausprägungen", 26);
const MAN = member("F-man", "C-beo", "S-beo", 1, "manifest", "direkt messbar oder beobachtbar", 27);
const LAT = member("F-lat", "C-beo", "S-beo", 2, "latent", "nicht direkt messbar oder beobachtbar", 27);
const UV = member("F-uv", "C-uvav", "S-uvav", 1, "unabhängig", "wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst", 28);
const AV = member("F-av", "C-uvav", "S-uvav", 2, "abhängig", "misst den Effekt der Variation der UV oder beschreibt das interessierende Merkmal", 28);
/** The Reader's sub-units' own facts: „kategorial“ in „Kategoriale Variable“ (run 10's homonym of R5), the AV twin in „Abhängige Variable“. */
const KAT_U = fact("F-kat-u", { conceptId: "C-kat", tier: "T3", subject: "kategorial", relation: ":", value: "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", page: 26,
  accept: [{ form: "kategorial", origin: "key" }], anchor: "kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen" });
const AV_U = fact("F-av-u", { conceptId: "C-av", tier: "T2", subject: "Abhängige Variable", relation: ":", value: "misst den Effekt der Variation der UV", page: 28,
  accept: [{ form: "Abhängige Variable", origin: "key" }, { form: "AV", origin: "page" }], anchor: "abhängig: misst den Effekt der Variation der UV" });
const STAT = [KAT, DIS, KON, MAN, LAT, UV, AV, KAT_U, AV_U];
const set = (id: string, conceptId: string, name: string, members: ItemFact[], page: number): ItemSet =>
  ({ id, conceptId, name, ordered: false, size: members.length, status: "complete", anchor: name, page, members });
const S_AUS = set("S-aus", "C-aus", "Möglichkeiten der Ausprägungen von Variablen", [KAT, DIS, KON], 26);
const S_BEO = set("S-beo", "C-beo", "Zwei Möglichkeiten der Beobachtbarkeit von Variablen", [MAN, LAT], 27);
const S_UVAV = set("S-uvav", "C-uvav", "Unabhängige und abhängige Variable", [UV, AV], 28);
/** The module lexicon of p26–p28; [P9h5b, X1] its members with their lists (`LexiconTerm.setId`), as `concept-module-lexicon.ts` stores them. */
const LEX: ModuleLexicon = { moduleCode: "M2", terms: [
  ...UNITS.map((u) => term(`concept:${u.id}`, "concept", u.id, u.name)), ...[KAT, DIS, KON, MAN, LAT, UV, AV].map((m) => ({ ...term(`member:${m.id}`, "set_member", m.id, m.subject), setId: m.setId as string })),
  term("fact:F-kat-u", "fact", "F-kat-u", "kategorial"), term("fact:F-av-u", "fact", "F-av-u", "Abhängige Variable", ["AV"]), term("fact:F-var", "fact", "F-var-p25", "Variable"),
] };
const SLIDES = new Map([["S1|26", { title: "VARIABLEN IN DER PSYCHOLOGIE", text: P26 }], ["S1|27", { title: "VARIABLEN IN DER PSYCHOLOGIE", text: P27 }], ["S1|28", { title: "VARIABLEN IN DER PSYCHOLOGIE", text: P28 }]]);
const CONCEPTS = UNITS.map((u) => concept(u.id, u.name, { kind: "Construct", kern: u.id === "C-uvav" }));
const C: DraftContext = ctxWith(STAT, { lexicon: LEX, units: UNITS, slides: SLIDES, pages: new Map([...SLIDES].map(([k, s]) => [k, `${s.title}\n${s.text}`])) },
  [S_AUS, S_BEO, S_UVAV], CONCEPTS);

console.log("§2 keys (SYS10-1)");
check("`unitTermOwners`: the unit „Kategoriale Variable“ owns the terms „kategorial“ — its own fact's and the list member's —, never another unit's",
  eq(unitTermOwners(LEX.terms, "Kategoriale Variable").sort(), ["C-kat", "F-kat", "F-kat-u"]) && !unitTermOwners(LEX.terms, "Diskrete Variable").includes("F-kat"));
check("`keyOwnersOnPage`: the member „kategorial“ names „Kategoriale Variable“ (H „Variable“ of its list), not „Kategoriale Daten“; „unabhängig“ names „Unabhängige Variable“",
  (() => { const o = keyOwnersOnPage(UNITS, LEX.terms, KAT, new Set(["F-kat", "F-dis", "F-kon"]), ["Möglichkeiten der Ausprägungen von Variablen"]);
    return o.includes("C-kat") && o.includes("F-kat-u") && !o.includes("C-kd") && !o.includes("C-dis"); })()
  && keyOwnersOnPage(UNITS, LEX.terms, UV, new Set(["F-uv", "F-av"])).includes("C-uv") && !keyOwnersOnPage(UNITS, LEX.terms, UV, new Set(["F-uv", "F-av"])).includes("C-av"));
const kKat = reverseKey(C, KAT, []), kUv = reverseKey(C, UV, []), kAv = reverseKey(C, AV, []), kMan = reverseKey(C, MAN, []);
check("`reverseKey`: the member „kategorial“ is no homonym of the unit's fact „kategorial“ (R5) and accepts „Kategoriale Variable“, printed or not",
  !kKat.reasons.length && eq(kKat.key.accept.map((a) => a.form), ["kategorial", "Kategoriale Variable"]) && eq(kMan.key.accept.map((a) => a.form), ["manifest", "Manifeste Variable"]), [kKat, kMan.key]);
check("…„unabhängig“ accepts the page's „Unabhängige Variable“ and „UV“, „abhängig“ „Abhängige Variable“ and „AV“ (L12's and L14's forms without an ALT)",
  eq(kUv.key.accept.map((a) => a.form), ["unabhängig", "Unabhängige Variable", "UV"]) && eq(kAv.key.accept.map((a) => a.form), ["abhängig", "Abhängige Variable", "AV"]), [kUv.key, kAv.key]);
check("`pageAliases`: a twin is a form, never pending; another list's „Latente Variable“ is none of the key „manifest“'s",
  (() => { const a = pageAliases(C, MAN, "manifest"); return a.forms.includes("Manifeste Variable") && !a.pending.includes("Manifeste Variable") && !a.forms.includes("Latente Variable"); })());
const graded = (a: string, key: TermKey, cueText: string) => { const m = nearMiss(a, key, gradeTerm(a, key, { lexicon: LEX, cue: cueText }), cueText); return m.verdict === "wrong" ? `wrong:${m.refusal}` : m.verdict; };
const MAN_CUE = "Wie wird eine Variable hinsichtlich ihrer Beobachtbarkeit klassifiziert, wenn sie unmittelbar messbar ist, wie etwa das Einkommen?";
const KAT_CUE = "Wie nennt man eine Variable, deren Ausprägungen verschiedenen Kategorien entsprechen?";
check("[P9h5 review, FID-2] the drafted keys graded: „Variable manifest“, „manifeste Variablen“, „Variable kategorial“ right (the twin left the cue's „Variable“ an echo; P9h5a: pending), the other twin wrong",
  eq(["Variable manifest", "manifeste Variablen", "manifest", "latente Variable", "Variable latent"].map((a) => graded(a, kMan.key, MAN_CUE)), ["correct", "correct", "correct", "wrong:closer_term", "wrong:closer_term"])
  && eq(["Variable kategorial", "kategoriale Variablen", "diskrete Variable"].map((a) => graded(a, kKat.key, KAT_CUE)), ["correct", "correct", "wrong:closer_term"]),
  [["Variable manifest", "latente Variable"].map((a) => graded(a, kMan.key, MAN_CUE)), ["Variable kategorial", "diskrete Variable"].map((a) => graded(a, kKat.key, KAT_CUE))]);

// §3 lists

const setCue = (setId: string, text: string) => quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: [setId] }), { L1: "L1", S1: setId }, C).drafts[0];
const R11 = setCue("S-uvav", "Variablen nach ihrer Funktion im Experiment – nenne die zwei Arten.");
const secretOf = (d: typeof R11) => (d.draft.secret.family === "set_recall" ? d.draft.secret : null) as Extract<typeof d.draft.secret, { family: "set_recall" }>;
const g11 = (a: string) => gradeSet(a, secretOf(R11), { lexicon: LEX, cue: R11.draft.text }, { strict: true });

console.log("§3 lists (SYS10-1)");
check("`setDraft`: the members inherit their reverse key's page forms — „unabhängig“: „Unabhängige Variable“, „UV“; „abhängig“: „Abhängige Variable“, „AV“",
  eq(secretOf(R11).members.map((m) => m.accept.map((a) => a.form)), [["unabhängig", "Unabhängige Variable", "UV"], ["abhängig", "Abhängige Variable", "AV"]]) && !R11.reasons.length,
  secretOf(R11).members);
check("R11/R16's answer „Unabhängige Variable | Abhängige Variable“ grades 2/2 for the check, so do „UV | AV“ and the bracketed lines",
  g11("Unabhängige Variable\nAbhängige Variable").verdict === "correct" && g11("UV\nAV").verdict === "correct" && g11("Unabhängige Variable (UV)\nAbhängige Variable (AV)").verdict === "correct"
  && g11("unabhängig\nabhängig").verdict === "correct", g11("Unabhängige Variable\nAbhängige Variable"));
check("…„Störvariable | AV“ is not the list (the „Störvariable“ line hits nothing), the head noun alone names no member, another list's twin intrudes",
  (() => { const s = g11("Störvariable\nAV"); return s.verdict !== "correct" && s.lines[0].member === null && s.lines[1].member === 1; })()
  && g11("Variable\nVariable").verdict === "wrong" && g11("Manifeste Variable\nAbhängige Variable").intrusions.length === 1);
check("[P9h5 review, FID-2] …the drafted members' natural lines in either order: „Variable unabhängig | Variable abhängig“, „unabhängige Variablen | abhängige Variablen“ 2/2 (the cue's „Variablen“ an echo)",
  g11("Variable unabhängig\nVariable abhängig").verdict === "correct" && g11("unabhängige Variablen\nabhängige Variablen").verdict === "correct"
  && g11("abhängige Variable\nunabhängige Variable").verdict === "correct", g11("Variable unabhängig\nVariable abhängig"));
const RAUS = setCue("S-aus", "Möglichkeiten der Ausprägungen von Variablen – nenne die drei.");
const gAus = (a: string) => gradeSet(a, secretOf(RAUS), { lexicon: LEX, cue: RAUS.draft.text }, { strict: true });
check("the adjective typology „kategorial/diskret/kontinuierlich“: „kategoriale Variable, diskrete Variable, kontinuierliche Variable“ is the list; the bare adjectives too",
  gAus("kategoriale Variable, diskrete Variable, kontinuierliche Variable").verdict === "correct" && gAus("kategorial\ndiskret\nkontinuierlich").verdict === "correct"
  && gAus("Kategoriale Variablen\nDiskrete Variablen\nKontinuierliche Variablen").verdict === "correct", gAus("kategoriale Variable, diskrete Variable, kontinuierliche Variable"));
check("…another list's „latente Variable“ for a member is an intrusion, never its hit",
  (() => { const s = gAus("kategorial\ndiskret\nlatente Variable"); return s.verdict !== "correct" && s.intrusions.length === 1 && s.hits.filter(Boolean).length === 2; })());

// §4 candidates

const MAN_KEY: TermKey = { label: "manifest", ownerId: "F-man", slotType: "term", accept: [{ form: "manifest", origin: "key" }], pending: [] };
const R7 = stored("I-r7", "reverse_cue", { family: "reverse_cue", key: MAN_KEY }, { conceptId: "C-beo", text: "Wie nennt man Variablen, die unmittelbar erfasst oder wahrgenommen werden können?",
  targets: targetsOf({ facts: ["F-man"], primary: { kind: "fact", id: "F-man" } }) });
const NO = { yes: false, note: "" };
const res = (fits: string[]): CheckResult => ({ key: "Q1", fits, why: "", answer: "", verdict: null, uses: [], operation: null, leak: NO, compound: NO, offContext: NO, ambiguous: NO, options: {} });
const keyMap = { Q1: "I-r7", N1: "fact:F-man", "key:F-man": "N1", N2: "concept:C-man", N3: "concept:C-lat" };
const labelOf = (id: string) => LEX.terms.find((t) => t.id === id)?.label;
const judged = (fits: string[], item = R7, o: Parameters<typeof judgeCandidates>[4] = { purpose: "draft", lexicon: LEX }) => judgeCandidates(res(fits), item, keyMap, labelOf, o);

console.log("§4 candidates (SYS10-1)");
check("R7's shape: „Manifeste Variable“ beside the key „manifest“ is its own line (the cue's „Variablen“, the unit's „… von Variablen“); „Latente Variable“ still retires",
  judged(["N1", "N2"]).ok && judged(["N2"]).ok && !judged(["N1", "N3"]).ok && judged(["N1", "N3"]).reason === "fits: also Latente Variable", [judged(["N1", "N2"]), judged(["N1", "N3"])]);
// [P9h6] the head-noun pin („Manifeste Variable“ without „Variable“ in cue or unit), re-premised: tests/test-team-keys-p9h6.ts §2.
check("[P9h5 review, RULES-2] …a cue without the head noun takes it from the unit („Möglichkeiten der Beobachtbarkeit von Variablen“): „Manifeste Variable“ still the key's own line (the grader alone retires it)",
  judged(["N1", "N2"], { ...R7, text: "Wie nennt man Merkmale, die unmittelbar erfasst oder wahrgenommen werden können?" }).ok
  && !judged(["N1", "N3"], { ...R7, text: "Wie nennt man Merkmale, die unmittelbar erfasst oder wahrgenommen werden können?" }).ok);

// §5 the settle

const src = (f: ItemFact, unitId: string) => ({ id: f.id, setId: f.setId ?? null, type: f.type, facet: f.facet, figure: false, unitId, sourceId: f.sourceId ?? "S1", page: f.page,
  slots: { subject: f.subject, relation: f.relation, value: f.value, keySlot: f.keySlot } });
const SETTLE_UNITS = UNITS.map((u) => ({ id: u.id, kern: u.id === "C-uvav", name: u.name, sourceId: u.sourceId, pageFrom: u.pageFrom, pageTo: u.pageTo }));
const membersOf = new Map([["S-aus", [KAT, DIS, KON].map((f) => src(f, "C-aus"))], ["S-uvav", [UV, AV].map((f) => src(f, "C-uvav"))]]);
const named = memberUnitsOf(SETTLE_UNITS, membersOf, (s) => (s === "S-aus" ? "C-aus" : "C-uvav"));
const reading = (f: ItemFact, heads?: ReadonlySet<string>) => ({ id: f.id, sourceId: f.sourceId ?? "S1", page: f.page, anchor: f.anchor, slots: { ...src(f, f.conceptId).slots, qualifier: f.qualifier }, heads });
const UVAV = headWordsOf("Unabhängige und abhängige Variable"), AVH = headWordsOf("Abhängige Variable");
const AV_FULL = { ...AV, anchor: "abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A und B) oder beschreibt das interessierende Merkmal" };

console.log("§5 the settle (SYS10-1)");
check("`memberUnitsOf`: „Kategoriale Variable“, „Diskrete Variable“, „Kontinuierliche Variable“ are named after the list's members, „Kategoriale Daten“ is not",
  named.get("C-kat")?.memberId === "F-kat" && named.get("C-dis")?.memberId === "F-dis" && named.get("C-kon")?.memberId === "F-kon" && !named.has("C-kd")
  && named.get("C-uv")?.memberId === "F-uv" && named.get("C-av")?.setId === "S-uvav", [...named]);
check("`nestedTwinsOf`: p28's „abhängig: …“ and „Abhängige Variable: misst …“ (anchor „abhängig: misst …“) take one slot; without the list's head noun they do not",
  eq(nestedTwinsOf([reading(AV_FULL, UVAV), reading(AV_U, AVH)]).get("F-av-u"), ["F-av"]) && !nestedTwinsOf([reading(AV_FULL), reading(AV_U)]).size
  && !nestedTwinsOf([reading({ ...AV_FULL, subject: "unabhängig" }, UVAV), reading(AV_U, AVH)]).size);

// §6 comma labels

const STEPS = ["Wundern, Raten, Fragen", "Theorie", "Forschungshypothese", "Forschungsfrage", "Operationalisierung", "Durchführung der Studie und Messung", "Daten", "Datenanalyse", "Interpretation",
  "Implikation für die Theorie"];
const PROCESS = { ordered: true, members: STEPS.map((label, i) => ({ label, accept: [{ form: label, origin: "key" as const }], position: i + 1, factId: `F-st-${i + 1}` })) };
const gp = (a: string | string[]) => gradeSet(a, PROCESS, { cue: "Nenne die Schritte des Forschungsprozesses in der richtigen Reihenfolge." }, { strict: true });

console.log("§6 comma labels (SYS10-3)");
check("the box „Wundern, Raten, Fragen“ (p23) is one line: numbered, plain, in one line with the others, as fields — 10 of 10",
  [STEPS.map((s, i) => `${i + 1}. ${s}`).join("\n"), STEPS.join("\n"), STEPS.join(", ")].every((a) => gp(a).verdict === "correct") && gp(STEPS).verdict === "correct"
  && gp(STEPS).lines[0].text === "Wundern, Raten, Fragen", gp(STEPS.join(", ")).lines.map((l) => l.text));
check("…its part alone is no hit, nor are its words on lines of their own; a list without a comma label splits as before",
  gp(["Wundern, Raten", ...STEPS.slice(1)].join("\n")).hits[0] === false && gp(["Wundern", "Raten", "Fragen", ...STEPS.slice(1)].join("\n")).hits[0] === false
  && eq(splitSetAnswer("1. Median, Modus 2) Spannweite; IQR"), ["Median", "Modus 2) Spannweite", "IQR"]) && eq(splitSetAnswer("Wundern, Raten, Fragen", (t) => t === "Wundern, Raten, Fragen"), ["Wundern, Raten, Fragen"]));

// §7 code's names cue

const FP = [1, 2, 3].map((pos) => fact(`F-fp-${pos}`, { conceptId: "C-fp", type: "sequence", facet: "logic", setId: "S-fp", pos, subject: STEPS[pos], relation: "", value: "", page: 23,
  accept: [{ form: STEPS[pos], origin: "key" }], anchor: STEPS[pos] }));
const S_FP: ItemSet = { id: "S-fp", conceptId: "C-fp", name: "Der Forschungsprozess", ordered: true, size: 3, status: "complete", anchor: "Der Forschungsprozess", page: 23, members: FP };
const C7 = ctxWith([...STAT, ...FP], { lexicon: LEX, units: UNITS, slides: SLIDES }, [S_AUS, S_BEO, S_UVAV, S_FP], [...CONCEPTS, concept("C-fp", "Forschungsprozess", { kind: "Method", kern: true })]);
const dead = ["set_values: beschreibe"];

console.log("§7 code's names cue (SYS10-15)");
check("a singular title is quoted after „Schritte von“ / „Elemente von“; a plural title keeps P9h4's text; English alike",
  namesCueText("Der Forschungsprozess", null, true, "german") === "Nenne die Schritte von „Der Forschungsprozess“ in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("Verteilung der Werte", 3, false, "german") === "Nenne die drei Elemente von „Verteilung der Werte“ mit ihren Namen."
  && namesCueText("Skalenniveaus", 4, true, "german") === "Nenne die vier Skalenniveaus in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("The research process", 3, true, "english") === "Name the three steps of “The research process” in the right order by their names."
  && pluralTitle("Möglichkeiten der Ausprägungen von Variablen", "german") && !pluralTitle("Der Forschungsprozess", "german") && titleNamesMember("Unabhängige und abhängige Variable", "abhängig")
  && !pluralTitle("Der Mittelwert", "german") && pluralTitle("Die Mittelwerte", "german") && !pluralTitle("Verteilung der Werte", "german"));
check("`namesCueDraft`: run 10's „Der Forschungsprozess“ gets „Nenne die drei Schritte von „Der Forschungsprozess“ …“; „Unabhängige und abhängige Variable“ none — it names its members",
  (() => { const fp = namesCueDraft(C7, cue("S1", "set", "x"), "S-fp", dead), uv = namesCueDraft(C7, cue("S1", "set", "x"), "S-uvav", dead);
    return fp.built?.draft.text === "Nenne die drei Schritte von „Der Forschungsprozess“ in der richtigen Reihenfolge mit ihren Namen." && !uv.built
      && !!uv.line?.startsWith(`${KERN_CORE}: „Unabhängige und abhängige Variable“`) && !!uv.line?.endsWith("names its member „unabhängig“: no names cue"); })(),
  [namesCueDraft(C7, cue("S1", "set", "x"), "S-fp", dead), namesCueDraft(C7, cue("S1", "set", "x"), "S-uvav", dead).line]);

finish("test-team-items-p9h5.ts");
