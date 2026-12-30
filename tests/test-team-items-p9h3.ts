// @suite teamitemsio
// Team engine — the fix round after run 8 (P9h3), item side, pure; thirteenth file of teamitemsio.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the eighth run (2026-10-03) → P9h3 after
 * P9h2, then run 9 (BINDING)“ and „Real-run findings — eighth live run (2026-10-03, width 6) → run 9 after P9h2“, Must 2):
 *   §1 (S3) R2, a numbered-frame Kern set ends with a live recall by names. Run 8's hand-over Kern's T1 set row (four
 *      members whose SUBJECTs differ only by a Roman number, each VALUE a name) retired its plain recall R4 on the solver's
 *      numbers-or-names note, and its redo L51 was a recall asking the numbered labels — trivia to the judges, 0 of 4 under
 *      P9h2's names; run 7's L30 went live on P9h2's excuse of the same note. Now: (a) code fails a set cue that asks such a list's
 *      numbers (`concept-item-drafts.ts › numberedCueIssues`, `› asksNumbers`, `› numberingIn`: a numbering word, the frame's
 *      numbers without a names word) — first round or redo — with rule 4's `set_values` [P9h6: a cue with no names word drafts as
 *      code's names cue, tests/test-concept-sets-p9h6.ts §6]; (b) `team-item-solve.ts ›
 *      ambiguityOverForms` never excuses a note whose other answer is the numbering, and a SUBJECT names no member there;
 *      (c) `team-item-acceptance.ts › judgeSolve` says so in rule 4's terms (`team-item-solve.ts › numberingReason`), which
 *      `› planRejections` carries into the one redo's REJECTED line, beside the MEMBERS by name; (d) the contract
 *      `concept-item-drafts.ts › asksMemberNames`, which `scripts/concept-team-accounting.ts › kernBar` counts such a set row
 *      through. A list of other names, a numbered frame whose VALUEs are no names and a numbered-label secret (P9f, run 4's
 *      R31) keep their rules.
 *   §2 (S4) R3 on the reverse key (Must 3, items-IT8-1): a key in a numbered frame takes its short name (run 8's Kern reverse L5,
 *      a „Typ-N-…“ member's key: the head with its number no match; `concept-item-keys.ts › frameShortNames`), and a SUBJECT
 *      list heading over its parts is no key (L38, a „…bestandteile: A und B“ key: the whole they make up wrong; `› listHeading`,
 *      `key_not_term`). The matcher's side of R3 (L5's frame, L17's arrow term, L28's heads) is `test-concept-match-fair-p9h3.ts`.
 *   §3 (S5) R4 on the Kern core's asks (Should 1): run 8's AB0 asked p18's importance remark beside the p19 rule, a „werden …
 *      <participle>“ passive. A remark is no askable core (`concept-item-core-cues.ts ›
 *      coreAskable`, so the rule is the sole core); a claim is asked by SUBJECT + RELATION lone or not, a passive with the
 *      participle (`› coreAskOf`, `› namesAsk`), which leaks no answer (`concept-item-cues.ts › valueLeaks`). The knowledge side
 *      of R4 is `test-concept-core-p9h3.ts`.
 * Every case has its unchanged counterpart. Test content: statistics (root rule 12) — the sums of squares of a factorial
 * ANOVA as a builder writes a numbered list (the number in SUBJECT, the name in VALUE). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 a numbered frame's recall asks the names (R2): the cue check, the solver's note, the redo, the contract
//   §2 the reverse key's numbered frame and list heading (R3)
//   §3 the Kern core's asks (R4): a remark is no askable core, a claim is asked by SUBJECT + RELATION

import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import { soleCoreOf, type ItemFact, type ItemReads, type ItemSet, type QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { coreAskOf, coreAskable, coreAsksOf, namesAsk } from "../src/lib/concepts/concept-item-core-cues";
import type { CheckResult } from "../src/lib/quiz/team-items-parse";
import { numberedFrame } from "../src/lib/concepts/concept-numbered-frame";
import { asksMemberNames, asksNumbers, numberingIn } from "../src/lib/concepts/concept-item-drafts";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { judgeSolve, planRejections, redoFixes, type Rejected } from "../src/lib/team/team-item-acceptance";
import { ambiguityOverForms, numberingReason, valueNamedFrame } from "../src/lib/team/team-item-solve";
import { reverseKey } from "../src/lib/team/team-item-keys";
import { listHeading } from "../src/lib/concepts/concept-item-keys";
import { PAGES, SCALES, byConcept, check, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, stored, taskOf, texts } from "./team-items-fixtures";

// §1 a numbered frame's recall asks the names (R2): the cue check, the solver's note, the redo, the contract

/** A member of the numbered list „3 Arten von Quadratsummen“ on page 8: its number in SUBJECT, its name in VALUE. */
const qs = (n: string, value: string, pos: number, setId = "S-qs") =>
  fact(`F-${setId}-${pos}`, { conceptId: "C-qs", type: "classification", setId, pos, subject: `Typ-${n}-Quadratsumme`, relation: ":", value, page: 8 });
const QS = [qs("I", "sequenzielle Quadratsumme", 1), qs("II", "hierarchische Quadratsumme", 2), qs("III", "partielle Quadratsumme/eindeutige Quadratsumme", 3)];
const QS_SET: ItemSet = { ...SCALES, id: "S-qs", conceptId: "C-qs", name: "3 Arten von Quadratsummen", ordered: false, size: 3, anchor: "Typ-I-Quadratsumme (sequenzielle Quadratsumme)", page: 8, members: QS };
/** The same numbers whose VALUEs are no names (P9f, run 4's R31): its numbered labels stay its recall. */
const CLAIMS = [qs("I", "wird schrittweise berechnet", 1, "S-qc"), qs("II", "wird je Effekt bereinigt", 2, "S-qc"), qs("III", "wird für alle Effekte bereinigt", 3, "S-qc")];
const CLAIM_SET: ItemSet = { ...QS_SET, id: "S-qc", members: CLAIMS };
const PAGE_8 = "Quadratsummen\nTyp-I-Quadratsumme (sequenzielle Quadratsumme): wird schrittweise berechnet\nTyp-II-Quadratsumme (hierarchische Quadratsumme): "
  + "wird je Effekt bereinigt\nTyp-III-Quadratsumme (partielle Quadratsumme/eindeutige Quadratsumme): wird für alle Effekte bereinigt";
const C = ctxWith([...QS, ...CLAIMS], { pages: new Map([...PAGES, ["S1|8", PAGE_8]]) }, [QS_SET, CLAIM_SET, SCALES],
  [...byConcept.values(), concept("C-qs", "Quadratsummen", { kern: true })]);
/** The list draft of one set cue (`quickDrafts` → `setDraft`). */
const draftOf = (text: string, set = QS_SET) => quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: [set.id] }), { L1: "L1", S1: set.id }, C).drafts[0];
const reasons = (text: string, set = QS_SET) => draftOf(text, set)?.reasons ?? ["no draft"];
const numbersAsked = (rs: readonly string[]) => rs.filter((r) => r.startsWith("set_values:") && r.includes("numbered list"));
const FRAMES = numberedFrame(QS.map((m) => m.subject));
/** The members' facts as a solve check reads them. */
const FACTS = new Map(QS.map((m) => [m.id, { subject: m.subject, value: m.value, sourceId: m.sourceId, page: m.page }]));
/** The plain recall as the list draft builds it now (P9h2: labels by VALUE, SUBJECT as `frame`), and a numbered-label secret
 *  as run 7's L30 and run 8's R4/L51 stored it (P9f). */
const PLAIN = "Nenne die drei Arten von Quadratsummen.";
const SECRET = draftOf(PLAIN)?.draft.secret as Extract<ItemSecret, { family: "set_recall" }>;
const LABELS: ItemSecret = { family: "set_recall", ordered: false, members: QS.map((m, i) => ({ label: m.subject, accept: [{ form: m.subject, origin: "key" as const }], position: i + 1, factId: m.id })) };
const item = (secret: ItemSecret = SECRET, text = PLAIN) => stored("I-qs", "set_recall", secret, { text, conceptId: "C-qs", dedupeKey: "q:set:S-qs:T-q",
  targets: { facts: QS.map((m) => m.id), sets: ["S-qs"], cores: [], procedures: [], edges: [], primary: { kind: "set", id: "S-qs" } } });
/** A solve check's result on the list: its answer and AMBIGUOUS note (none: no flag). */
const solved = (answer: string, note = ""): CheckResult => ({
  key: "Q1", fits: [], why: "", answer, verdict: null, uses: [], operation: "recall", leak: { yes: false, note: "" }, compound: { yes: false, note: "" },
  offContext: { yes: false, note: "" }, ambiguous: { yes: !!note, note }, options: {},
});
const NAMES = "sequenzielle Quadratsumme\nhierarchische Quadratsumme\npartielle Quadratsumme";
/** Run 8's R4 note, rebuilt in statistics: the numbers bare, the names bracketed. */
const R4_NOTE = "Die Arten können entweder als Typ I bis Typ III oder mit ihren Bezeichnungen (sequenzielle, hierarchische, partielle Quadratsumme) benannt werden.";

async function s1() {
  console.log("P9h3 §1 (S3) — R2: a numbered frame's recall asks its names; the numbering is no answer, and its redo is told so");
  check("the list draft is P9h2's: each member by its VALUE name, its numbered SUBJECT as `frame` (the frame this round reads)",
    eq(SECRET?.members.map((m) => [m.label, m.frame]), [["sequenzielle Quadratsumme", "Typ-I-Quadratsumme"], ["hierarchische Quadratsumme", "Typ-II-Quadratsumme"],
      ["partielle Quadratsumme/eindeutige Quadratsumme", "Typ-III-Quadratsumme"]]) && eq(valueNamedFrame(SECRET, FACTS), FRAMES), SECRET);

  // (a) the cue check
  check("(a) run 8's L51 shape fails code: „nach ihrer Typbezeichnung (nicht nach ihrer Bezeichnung)“ asks the numbers — rule 4's `set_values` (before: it passed)",
    eq(numbersAsked(reasons("Nenne die drei Arten von Quadratsummen nach ihrer Typbezeichnung (nicht nach ihrer Bezeichnung).")),
      ["set_values: „Typbezeichnung“ asks the numbers of a numbered list — ask its members' names (MEMBERS)"]));
  check("[P9h6 re-premise] …the frame's numbers or a numbering word without a names word („Typ I bis III“, „Nummer“, …) draft as code's names cue: no `set_values`",
    ["Nenne die drei Quadratsummen vom Typ I bis III.", "Nenne die drei Quadratsummen-Typen I–III.", "Nenne die drei Arten von Quadratsummen (I, II und III).",
      "Nenne die drei Arten von Quadratsummen nach ihrer Nummer.", "Nenne die drei Arten von Quadratsummen in römischen Ziffern.", "Nenne die drei Arten von Quadratsummen mit Typnummer."]
      .every((t) => !reasons(t).length && draftOf(t)?.draft.text === "Nenne die drei Arten von Quadratsummen mit ihren Namen."), ["Nenne die drei Quadratsummen-Typen I–III."].map((t) => reasons(t)));
  const byNames = ["Nenne die drei Arten von Quadratsummen mit ihren Bezeichnungen.", "Wie heißen die drei Arten von Quadratsummen?", PLAIN,
    "Nenne die drei Arten von Quadratsummen vom Typ I bis III mit ihren Namen.", "Nenne die drei Arten von Quadratsummen mit ihren Bezeichnungen, nicht nach Typ I–III.",
    "Nenne die drei Arten von Quadratsummen, nicht nach ihrer Typbezeichnung, sondern mit ihren Bezeichnungen.", "Wie nennt man die drei Quadratsummen vom Typ I bis III?"];
  check("…a cue asking the names passes code with every member — plain, a names word beside the numbers, the numbering negated („nicht nach …“)",
    byNames.every((t) => !reasons(t).length && draftOf(t)?.draft.secret.family === "set_recall" && (draftOf(t)?.draft.secret as typeof SECRET).members.length === 3),
    byNames.map((t) => reasons(t)));
  check("…never a list verb opening the cue („Benenne …“), nor one numbered member named alone („… beginnend mit Typ I“: one number is no numbering)",
    numbersAsked(reasons("Benenne die drei Quadratsummen vom Typ I bis III.")).length === 1 && !reasons("Nenne die drei Arten von Quadratsummen, beginnend mit Typ I.").length);
  check("unchanged: a numbered frame whose VALUEs are no names keeps its numbered labels, its „Typbezeichnung“ cue passes (P9f R31); a list of other names too",
    !reasons("Nenne die drei Arten von Quadratsummen nach ihrer Typbezeichnung.", CLAIM_SET).length && (draftOf(PLAIN, CLAIM_SET)?.draft.secret as typeof SECRET).members[0].label === "Typ-I-Quadratsumme"
    && !numbersAsked(reasons("Nenne die vier Skalenniveaus nach ihrer Nummer in der richtigen Reihenfolge.", SCALES)).length);

  // the words, pure
  const hit = (t: string) => numberingIn(t, FRAMES)?.at ?? null;
  check("`numberingIn`: a numbering word as written; two of the frame's numbers after its head word (Roman, Arabic, a compound head) or in one Roman run",
    hit("nach ihrer Typbezeichnung") === "Typbezeichnung" && hit("über die Nummerierung") === "Nummerierung" && hit("Typ I bis Typ III") === "Typ I … Typ III"
    && hit("Typ 1 und Typ 2") === "Typ I … Typ II" && hit("die Quadratsummentypen I–III") === "Typ I … Typ III" && hit("die Quadratsummentypen 1 und 3") === "Typ I … Typ III"
    && hit("die Arten (I bis III)") === "Typ I … Typ III"
    && hit("Typ-I- und Typ-II-Quadratsumme") === "Typ I … Typ II" && hit("Name them by number.") === "by number", [hit("die Quadratsummentypen I–III")]);
  check("…none: one number, a count, a number of no member, a negated or an `instead` numbering, no frame for the numbers (a numbering word still counts)",
    [hit("Typ III heißt auch eindeutige Quadratsumme"), hit("Typ III heißt auch eindeutige Quadratsumme (vgl. Abschnitt I)"), hit("Nenne die 3 Typen der Quadratsumme"),
      hit("Typ IV und Typ V"), hit("nicht nach Typ I–III"),
      hit("nicht nach ihrer Typbezeichnung"), hit("statt nach Typbezeichnung")].every((x) => x === null)
    && numberingIn("Typ I bis Typ III", null) === null && numberingIn("nach ihrer Typbezeichnung", null)?.at === "Typbezeichnung");
  check("…„nicht nur … sondern auch“ negates nothing; `asksNumbers` lets the numbers stand beside a names word, never a numbering word",
    hit("nicht nur nach Typ I bis III, sondern auch …") === "Typ I … Typ III" && asksNumbers("Wie heißen die Quadratsummen vom Typ I bis III?", FRAMES) === null
    && asksNumbers("nach ihrer Typbezeichnung und Bezeichnung", FRAMES) === "Typbezeichnung" && asksNumbers("Nenne die Quadratsummen vom Typ I bis III.", FRAMES) === "Typ I … Typ III");

  // (b) the solver's note
  const before = R4_NOTE.replace("entweder als Typ I bis Typ III oder ", "");
  check("(b) `ambiguityOverForms`: run 8's R4 note — the numbering bare, every bracketed phrase a member's name — is no longer excused (P9h2: excused); without the numbering it is",
    !ambiguityOverForms(R4_NOTE, item(), FACTS) && ambiguityOverForms(before, item(), FACTS), [R4_NOTE, before]);
  check("…nor a note whose other answer is one member's SUBJECT („(Typ-III-Quadratsumme)“: P9h2 counted it as the member's name); its two names stay one answer",
    !ambiguityOverForms("Das dritte Glied kann „partielle Quadratsumme“ (Typ-III-Quadratsumme) heißen.", item(), FACTS)
    && ambiguityOverForms("Typ III heißt „partielle Quadratsumme“ oder „eindeutige Quadratsumme“.", item(), FACTS));
  check("unchanged: a numbered-label secret's short names are its own (P9f R31: „Typ I bis Typ III“ beside its VALUEs is excused); no frame, no R2",
    ambiguityOverForms("Die Glieder heißen „Typ I bis Typ III“ oder „sequenzielle Quadratsumme, hierarchische Quadratsumme, partielle Quadratsumme“.", item(LABELS), FACTS)
    && valueNamedFrame(LABELS as typeof SECRET, FACTS) === null);

  // (c) the check's verdict and the redo
  const ambiguous = judgeSolve(solved(NAMES, R4_NOTE), item(), { Q1: "I-qs" }, FACTS);
  const numbers = judgeSolve(solved("Typ I\nTyp II\nTyp III"), item(), { Q1: "I-qs" }, FACTS);
  const hint = "set_values: „Typ I … Typ III“ — its numbers answer a numbered list too; ask its members' names (MEMBERS), never their numbers";
  check("(c) `judgeSolve`: the ambiguity over the numbering retires the recall with rule 4's reason beside the note (run 8's R4: the note alone)",
    !ambiguous.ok && ambiguous.reason === `ambiguous: ${R4_NOTE}; ${hint}`, ambiguous.reason);
  check("…an answer of the numbers alone misses the list and says why; the names pass; a wrong name beside the numbers is a miss alone",
    numbers.reason === `answer: not the list; ${hint}` && judgeSolve(solved(NAMES), item(), { Q1: "I-qs" }, FACTS).ok
    && judgeSolve(solved("Typ I: sequenziell\nTyp II: hierarchisch\nTyp III: Fehlerquadratsumme"), item(), { Q1: "I-qs" }, FACTS).reason === "answer: not the list",
    numbers.reason);
  check("unchanged: a numbered-label secret, a list of other names and a passing check get no such reason (`numberingReason` null)",
    numberingReason({ note: R4_NOTE }, item(LABELS), FACTS) === null && numberingReason({ note: R4_NOTE }, { secret: { family: "forward_cue", elements: [] } }, FACTS) === null
    && judgeSolve(solved(NAMES), item(), { Q1: "I-qs" }, FACTS).reason === null);
  const rejected = (count: number): Rejected & { count: number } => ({ itemId: "I-qs", dedupeKey: "q:set:S-qs:T-q", ref: "S-qs", form: "set", facts: QS.map((m) => m.id),
    text: PLAIN, reason: ambiguous.reason ?? "", lectureId: "L1", role: "author_quick", authorTaskId: "T-q", count });
  const plan = planRejections([rejected(1)], { key: "qa:L1-S-qs", priorityClass: 1, priority: 80 }, new Map());
  const input = plan.followUps[0]?.input as unknown as QuickTaskInput | undefined;
  check("`planRejections`: the first rejection brings the one redo, its request carrying the reason (`redoFixes`); a second marks the list unsuitable",
    redoFixes(ambiguous.reason ?? "") && plan.followUps.length === 1 && eq(input?.setIds, ["S-qs"]) && eq(input?.redo, [{ ref: "S-qs", form: "set", text: PLAIN, reason: ambiguous.reason }])
    && eq(planRejections([rejected(2)], { key: "qa:L1-S-qs", priorityClass: 1, priority: 80 }, new Map()).unsuitable, QS.map((m) => ({ factId: m.id, form: "set" }))), input);
  const setReads: ItemReads = { ...reads, sets: async (_u, ids) => [QS_SET].filter((s) => ids.includes(s.id)) };
  const composed = texts(await itemsIO(setReads).quick.compose(ctxOf(), taskOf("qa:redo:qa:L1-S-qs", "author_quick", input as QuickTaskInput))).join("\n");
  check("…its SET block shows the MEMBERS by name and a REJECTED line that names the numbering and asks the names (no prompt text changed)",
    composed.includes("MEMBERS: sequenzielle Quadratsumme ; hierarchische Quadratsumme ; partielle Quadratsumme/eindeutige Quadratsumme")
    && composed.includes(`REJECTED: - set: ${PLAIN} — ambiguous: ${R4_NOTE}; ${hint}`), composed.slice(composed.indexOf("SET: S1"), composed.indexOf("SET: S1") + 700));

  // (d) the contract
  const row = (text: string, members: readonly (string | { label: string; frame?: string })[]) => ({ family: "set_recall", text, members });
  check("(d) `asksMemberNames`: a draft by the names whose cue asks no numbers — plain or naming the names — yes; L51's shape no",
    asksMemberNames(draftOf(PLAIN)!.draft) && asksMemberNames(draftOf(byNames[0])!.draft) && asksMemberNames(draftOf(byNames[3])!.draft)
    && !asksMemberNames(draftOf("Nenne die drei Arten von Quadratsummen nach ihrer Typbezeichnung.")!.draft));
  check("…a stored recall of the numbered labels no (run 7's L30, run 8's L51), whatever its cue; an items.json row by its labels the same",
    !asksMemberNames(item(LABELS)) && !asksMemberNames(item(LABELS, byNames[0])) && !asksMemberNames(row(PLAIN, QS.map((m) => m.subject)))
    && asksMemberNames(row(PLAIN, QS.map((m) => m.value))) && !asksMemberNames(row("… nach ihrer Typbezeichnung.", QS.map((m) => m.value)))
    && !asksMemberNames(row("Nenne die Quadratsummen vom Typ I bis III.", QS.map((m) => ({ label: m.value, frame: m.subject })))));
  check("…another family no; a list of other names yes unless its cue names a numbering word",
    !asksMemberNames({ text: PLAIN, family: "forward_cue", secret: { family: "forward_cue", elements: [] } }) && !asksMemberNames({ text: PLAIN, family: "reverse_cue" })
    && asksMemberNames(draftOf("Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", SCALES)!.draft)
    && !asksMemberNames(row("Nenne die vier Skalenniveaus nach ihrer Nummer.", ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"])));
}

// §2 the reverse key's numbered frame and list heading (R3)

/** Run 8's L5 and L38 shapes in statistics: sums of squares numbered in a frame, a test's parts under a heading. */
const ss = (id: string, subject: string, value: string, o: Partial<ItemFact> = {}) => fact(id, { conceptId: "C-ss", type: "definition", subject, relation: ":", value, page: 9, ...o });
const SS1 = ss("F-ss1", "Typ-I-Quadratsumme", "wird schrittweise berechnet");   // its peer only in the lexicon (C2)
const MEMBERS = [1, 2].map((n) => ss(`F-sm${n}`, `Typ-${"I".repeat(n)}-Quadratsumme`, `Zerlegung ${n}`, { setId: "S-ss", pos: n }));   // peers in a set
const PARTS = ss("F-parts", "Testbestandteile", "Itempool und Auswertungsregeln");
const KEYS = [ss("F-one", "Testbestandteile", "der Itempool"), ss("F-prop", "Testbestandteile", "kurz und verständlich"), ss("F-vc", "Varianzkomponenten", "Personen, Rater und Residuum"),
  ss("F-kind", "Skalenniveaus", "Nominalskala und Ordinalskala"), ss("F-val", "Testbestandteile", "Itempool und Auswertungsregeln", { keySlot: "value" })];
const C2_BASE = ctxWith([SS1, ...MEMBERS, PARTS, ...KEYS], {}, [], [...byConcept.values(), concept("C-ss", "Quadratsummen")]);
const C2 = { ...C2_BASE, lexicon: { ...C2_BASE.lexicon, terms: [...C2_BASE.lexicon.terms, { id: "fact:F-ss2", ownerKind: "fact" as const, ownerId: "F-ss2", label: "Typ-II-Quadratsumme", forms: [], slotType: "term" as const }] } };
const forms = (f: ItemFact, c = C2) => reverseKey(c, f, []).key.accept.map((a) => a.form);
const draft2 = (form: "reverse" | "forward", text: string) => quickDrafts({ cues: [cue("F1", form, text)] }, quickInput({ factIds: [PARTS.id] }), { L1: "L1", F1: PARTS.id }, C2).drafts[0];

async function s2() {
  console.log("P9h3 §2 (S4) — R3 on the reverse key: a numbered frame's short name (L5); a list heading is no key (L38)");
  check("(L5) a key in a numbered frame takes its short name as a page form, its peer in the lexicon or its set (before: the label alone)",
    eq(forms(SS1), ["Typ-I-Quadratsumme", "Typ I"]) && eq(forms(MEMBERS[0], C2_BASE), forms(SS1)) && !reverseKey(C2, SS1, []).reasons.length, [forms(SS1), forms(MEMBERS[0], C2_BASE)]);
  check("…never a number the label does not print („Typ 1“ would leak a cue's „1“; the matcher reads it), none without a peer", eq(forms(SS1, C2_BASE), ["Typ-I-Quadratsumme"]));
  const why = reverseKey(C2, PARTS, []).reasons;
  check("(L38) a SUBJECT part heading over a list of parts is no key: `key_not_term`, no re-author fixes it (before: a live reverse card)",
    why.some((r) => r.startsWith("key_not_term: „Testbestandteile“ heads a list of its parts")) && !redoFixes(why.join("; ")), why);
  const rev = draft2("reverse", "Wie heißen Itempool und Auswertungsregeln eines Tests zusammen?"), fwd = draft2("forward", "Testbestandteile – welche zwei gehören dazu?");
  check("…its reverse draft retires at once with that reason alone; its forward draft passes code",
    eq(rev?.reasons, [why[0]]) && fwd?.form === "forward" && !fwd.reasons.length, [rev?.reasons, fwd?.reasons]);
  check("…over one thing or a property, a term („Varianzkomponenten“) or kind heading, a VALUE key: keys; `listHeading` reads raw slots",
    KEYS.every((f) => !reverseKey(C2, f, []).reasons.length) && listHeading("Testbestandteile", "Items, Instruktion; Auswertung") && !listHeading("test constituents", "items and scoring rules")
    && !listHeading("Testbestandteile", "-") && !listHeading("Hauptkomponenten", "PC1 und PC2"));
}

// §3 the Kern core's asks (R4): a remark is no askable core, a claim is asked by SUBJECT + RELATION

/** Run 8's AB0 shape in test theory: a remark, the rule (a passive whose VALUE ends in its participle), an onset claim. */
const ktt = (id: string, subject: string, relation: string, value: string) => fact(id, { conceptId: "C-ktt", type: "property", facet: "claim", subject, relation, value,
  page: 15, anchor: `${subject} ${relation} ${value}` });
const KTT = "Klassische Testtheorie", REM = ktt("F-rem", "Reliabilität und Validität", "sind", "am wichtigsten"), ONSET = ktt("F-on", "Lernzuwachs", "beginnt", "nach drei Wochen Übung");
const RULE = ktt("F-rule", "Messwerte", "werden", "nur als Summe aus wahrem Wert und Messfehler gebildet"), SPREAD = ktt("F-spr", "Testwerte", "streuen", "um den wahren Wert");
const C_KTT = concept("C-ktt", KTT, { kind: "Theory", kern: true }), CORE = [REM, RULE, ONSET];
const C3 = ctxWith(CORE, { pages: new Map([...PAGES, ["S1|15", `${KTT}\n${CORE.map((f) => f.anchor).join("\n")}`]]) }, [], [...byConcept.values(), C_KTT]);
const coreDraft = (text: string) => {
  const d = quickDrafts({ cues: [cue("U1", "core", text)] }, quickInput({ coreIds: ["C-ktt"] }), { L1: "L1", U1: "C-ktt" }, C3).drafts[0];
  return { reasons: d?.reasons ?? ["no draft"], elements: d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => e.factIds[0]) : [] };
};

async function s3() {
  console.log("P9h3 §3 (S5) — R4: a remark is no askable core; a claim is asked by SUBJECT + RELATION, a passive with its participle");
  const asks = coreAsksOf("Theory", CORE, KTT, "german");
  check("(b) the remark is no askable core: the rule is the sole core (before: one of two, a fact row beside the core row, run 8's L56) and ASKS names it alone",
    eq(coreAskable("Theory", CORE).map((f) => f.id), ["F-rule"]) && soleCoreOf(C_KTT, CORE) === "F-rule" && asks === "Messwerte werden gebildet", asks);
  check("(c) a passive is asked with its VALUE's participle (before: „Messwerte“), lone or beside another claim (before: SUBJECTs only), in English too",
    coreAskOf(RULE, KTT, "german", true) === "Messwerte werden gebildet" && coreAsksOf("Theory", [RULE, SPREAD], KTT, "german") === "Messwerte werden gebildet ; Testwerte streuen"
    && coreAskOf({ ...RULE, subject: "observed scores", relation: "are", value: "formed only from true score and error" }, "test theory", "english") === "observed scores are formed");
  check("…a copula with an adjective keeps the SUBJECT („Messfehler – sind – unsystematisch und unkorreliert“)",
    coreAskOf({ ...RULE, subject: "Messfehler", relation: "sind", value: "unsystematisch und unkorreliert" }, KTT, "german") === "Messfehler");
  const named = (cue: string) => namesAsk(cue, RULE, KTT, "german", true);
  check("`namesAsk`: the participle or its noun names the ask; the open „was gilt für …?“ does not (run 8's R16 and L59 shape)",
    named(`${KTT} – nach welcher Regel werden Messwerte gebildet?`) && named(`${KTT} – welche Einschränkung gilt für die Bildung der Messwerte?`) && !named(`${KTT} – was gilt für Messwerte?`));
  const noun = coreDraft(`${KTT} – welche Einschränkung gilt für die Bildung der Messwerte? Ein Satz.`), open = coreDraft(`${KTT} – was gilt für Messwerte sowie Reliabilität und Validität? Zwei Sätze.`);
  check("the core draft keeps the rule as its one element (never the remark, never the onset) and passes; the open cue fails `element_core`",
    !noun.reasons.length && eq(noun.elements, ["F-rule"]) && open.reasons.some((r) => r.startsWith("element_core")), [noun, open]);
  const verb = coreDraft(`${KTT} – nach welcher Regel werden Messwerte gebildet? Ein Satz.`), told = coreDraft(`${KTT} – werden Messwerte aus wahrem Wert und Messfehler gebildet?`);
  check("…its cue may name the participle (before: `answer_in_cue: gebildet`, `valueLeaks`); a VALUE word still leaks",
    !verb.reasons.length && eq(verb.elements, ["F-rule"]) && told.reasons.includes("answer_in_cue: messfehler") && !told.reasons.includes("answer_in_cue: gebildet"), [verb, told]);
}

async function main() {
  await s1();
  await s2();
  await s3();
  finish("test-team-items-p9h3.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
