// @suite teamitemsio
// Konzept-Lernen team engine — the item roles' code decisions, pure (no database, no model; statistics only).
// Second file of `npm run test:teamitemsio`; fixtures: tests/team-items-fixtures.ts.
/*
 * What is pinned, and why it matters (book §5.3.1, §5.3.3, §5.3.5, K-R8):
 *   §3 drafts: code sets the TermKey (ALT on the page → accept, off it → pending, another term's name
 *      dropped, a homonym rejected), a number key's NumberKey and its solve route, persons, the
 *      forward elements, list members and payload, brief and core elements; the authoring checks'
 *      reasons; closed options by candidate, WHY lines held to their facts, statement verdicts.
 *   §4 acceptance: FITS exactly the key; solve flags, operation by depth, verdict, number, list and
 *      forward answers; the option lenses (context: exactly the key; world: a distractor true rejects,
 *      the key false keeps it „Laut Vorlesung“).
 *   §5 the rejection loop: one re-author with the reason, the second rejection marks the form unsuitable.
 *   §6 P8b (first Abo item preview): a list's members by their SUBJECT whatever side their TYPE keys
 *      (every list had empty members), round-tripped compose → scripted reply → parse → drafts →
 *      stored row → blind solve; KEY_ALT kept only across languages, screened, graded like the key
 *      and folded into the key's candidate line; a forward card standing in for a reverse one.
 */
// SECTIONS (grep "^// §"):
//   §3 drafts · §4 acceptance · §5 rejection loop · §6 P8b

import type { CheckResult, QuickReply } from "../src/lib/quiz/team-items-parse";
import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import { gradeTerm } from "../src/lib/concepts/concept-match";
import { renderFact } from "../src/lib/concepts/concept-facts";
import { askableMembers, cueFormsFor, type ClosedTaskInput, type ItemCheckTaskInput, type QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { numberKeyOf, solvesNumberKey } from "../src/lib/quiz/team-item-numbers";
import { memberAcceptOf, memberLabelOf } from "../src/lib/concepts/concept-item-terms";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { checkCandidates, itemsIO, optionLetters, type ClosedTarget } from "../src/lib/quiz/team-items-io";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { citations, closedDrafts } from "../src/lib/team/team-item-closed";
import { judgeCandidates, judgeOptions, judgeSolve, planRejections, rejectedOf } from "../src/lib/team/team-item-acceptance";
import {
  ALPHA, A_IND, A_NORM, ASSUMPTIONS, B_NOM, B_ORD, EN_LEXICON, FACTS, LEVELS, byConcept, byFact, INT, K_COV, K_MD_DROP, K_RANGE, LECTURE, LEXICON, MED, NOM, ORD, PHRASE, RAT, REV_SD, SC_ITEM, SCOPED,
  SD, SD_KEY, SE_EN, STATEMENT_ITEM, TERM_VALUE, VAR, check, ctxOf, throwsAsync,
  draftCtx, eq, finish, io, reads, stored, targetsOf, taskOf, term, texts,
} from "./team-items-fixtures";

// §3 drafts
function drafts() {
  console.log("drafts: code sets keys, elements, members, options; the authoring checks give reasons");
  const input: QuickTaskInput = { lectureId: "L1", factIds: ["F-sd", "F-md", "F-alpha", "F-pf"], setIds: ["S-sk"], studyIds: ["C-ans"], coreIds: ["C-sd"] };
  const keyMap = { L1: "L1", F1: "F-sd", F2: "F-md", F3: "F-alpha", F4: "F-pf", S1: "S-sk", U1: "C-ans", U2: "C-sd" };
  const cue = (key: string, form: QuickReply["cues"][number]["form"], text: string, alt: string[] = []) => ({ key, form, text, alt });
  const reply: QuickReply = { cues: [
    cue("F1", "reverse", "Welches Streuungsmaß ist die Quadratwurzel der Varianz?", ["SD", "Sigma", "Varianz", "Standardabweichung"]),
    cue("F1", "forward", "Standardabweichung – wie hängt sie mit der Varianz zusammen? Ein Satz."),
    cue("F2", "forward", "Median – wie verhält er sich bei extremen Werten? Ein Satz."),
    cue("F3", "reverse", "Wie hoch ist Cronbachs Alpha der Skala?"),
    cue("F3", "forward", "Cronbachs Alpha – welcher Wert? Ein Satz."),
    cue("F4", "reverse", "Wer entwickelte einen Test für abhängige Korrelationen?"),
    cue("S1", "set", "Nenne die vier Skalenniveaus in der richtigen Reihenfolge."),
    cue("U1", "study_brief", "Anscombe (1973): Beschreibe Vorgehen und Ergebnis (mit Richtung) in zwei Sätzen."),
    cue("U2", "core", "Was besagt die Standardabweichung im Kern? Zwei bis drei Sätze."),
    cue("F9", "reverse", "?"),
  ] };
  // [P9f, call 3] F-sd is the Kern C-sd's only core fact: a call holding C-sd's core drafts no fact item of it, so the
  // fact drafts are read from the same reply without the core (`facts0`), the core draft from the whole input.
  const facts0: QuickTaskInput = { ...input, coreIds: [] };
  const { drafts: ds, warnings } = quickDrafts(reply, facts0, keyMap, draftCtx());
  const by = (ref: string, form: string) => ds.find((d) => d.ref === ref && d.form === form);
  const rev = by("F-sd", "reverse"), key = rev?.draft.secret.family === "reverse_cue" ? rev.draft.secret.key : null;
  check("reverse: the TermKey is the fact's key with its page forms; ALT on the page joins ACCEPT, ALT off it stays pending, another term's name (Varianz) is screened out",
    !!key && key.label === "Standardabweichung" && eq(key.accept.map((a) => [a.form, a.origin]), [["Standardabweichung", "key"], ["SD", "page"]]) && eq(key.pending, ["Sigma"])
    && key.slotType === "term" && key.ownerId === "F-sd" && !rev?.reasons.length, { key, reasons: rev?.reasons });
  check("the draft row: q:<form>:<ref>:<task>, breadth, verifying, its fact as primary target, author and model recorded",
    rev?.draft.dedupeKey === "q:reverse:F-sd:T-q" && rev.draft.lane === "breadth" && rev.draft.status === "verifying" && eq(rev.draft.targets.primary, { kind: "fact", id: "F-sd" })
    && rev.draft.authorRole === "author_quick" && rev.draft.promptKey === "concept_quick_author" && rev.draft.servedModel === "gemini-cli-flash-latest" && rev.checkFamily === "reverse_cue"
    && rev.draft.conceptId === "C-sd" && rev.draft.cardKind === "Definition" && rev.draft.moduleCode === "M2");
  check("forward naming the value („Varianz“) is rejected by check 1", !!by("F-sd", "forward")?.reasons.some((r) => r.startsWith("answer_in_cue")), by("F-sd", "forward")?.reasons);
  const fwd = by("F-md", "forward");
  check("forward: E1 the fact; a thin qualifier („weitgehend“) stays in its line (P8b 3: never an element of its own)", fwd?.draft.secret.family === "forward_cue" && eq(fwd.draft.secret.elements.map((e) => [e.id, e.text, e.core]),
    [["E1", "Median ist weitgehend robust gegenüber Ausreißern", true]]) && !fwd.reasons.length && fwd.draft.form === "forward", fwd?.draft.secret);
  const qualified = (qualifier: string, text = "Median – wie verhält er sich bei extremen Werten? Ein Satz.") => {
    const f = { ...MED, id: "F-q", qualifier };
    const d = quickDrafts({ cues: [cue("F1", "forward", text)] }, { ...input, factIds: ["F-q"] }, { L1: "L1", F1: "F-q" },
      draftCtx({ facts: new Map([...byFact, [f.id, f]]) })).drafts[0];
    return { elements: d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => [e.id, e.text, e.core]) : null, reasons: d?.reasons };
  };
  const line = (qualifier = "") => renderFact({ ...MED, qualifier });
  const condition = qualified("nur bei symmetrischen Verteilungen"), example = qualified("z. B. Einkommen; oft"), longExample = qualified("z. B. bei Einkommen und Mietpreisen");
  const content = qualified("statt des arithmetischen Mittels"), counted = qualified("statt des arithmetischen Mittels", "Median – nenne zwei Eigenschaften bei extremen Werten.");
  check("…P9b Must 9: a condition the card does not name is a non-core E2; an example is never core — a short one dropped, a longer one a non-core element; another part is core only with a count",
    eq(condition.elements, [["E1", line(), true], ["E2", "nur bei symmetrischen Verteilungen", false]]) && eq(example.elements, [["E1", line("oft"), true]])
    && eq(longExample.elements, [["E1", line(), true], ["E2", "z. B. bei Einkommen und Mietpreisen", false]])
    && eq(content.elements, [["E1", line(), true], ["E2", "statt des arithmetischen Mittels", false]]) && eq(counted.elements, [["E1", line(), true], ["E2", "statt des arithmetischen Mittels", true]])
    && [condition, example, longExample, content, counted].every((x) => !x.reasons?.length), [condition, example, longExample, content, counted]);
  const named = qualified("nur bei symmetrischen Verteilungen", "Bei symmetrischen Verteilungen: Wie verhält sich der Median bei extremen Werten? Ein Satz.");
  check("…a condition the card names is no element at all, and naming it leaks nothing (Must 9: a condition named in the cue)",
    eq(named.elements, [["E1", line(), true]]) && !named.reasons?.length, named);
  const num = by("F-alpha", "reverse"), numKey = num?.draft.secret.family === "reverse_cue" ? num.draft.secret.key : null;
  check("a number key: slot type number with its printed value and precision, checked by solving (not among candidates)",
    numKey?.slotType === "number" && numKey.number?.value === 0.91 && numKey.number.decimals === 2 && num?.checkFamily === "forward_cue", numKey);
  check("numberKeyOf: „30 %“, „10.000“ (thousands), „−0,5“; two numbers → none", numberKeyOf({ ...ALPHA, value: "30 %" })?.unit === "%" && numberKeyOf({ ...ALPHA, value: "10.000" })?.value === 10000
    && numberKeyOf({ ...ALPHA, value: "−0,5" })?.value === -0.5 && numberKeyOf({ ...ALPHA, value: "1 bis 3" }) === null);
  // P8 review C01: a statistics key's three decimals are never a thousands group
  const nk = (value: string, language?: string) => numberKeyOf({ ...ALPHA, value }, language);
  check("numberKeyOf: after a leading 0 the group is decimals („0.500“ = 0.5, „0.001“, „0,500“); an English deck's dot is the decimal point („1.960“ = 1.96) and its comma the thousands („1,000“); a German „10.000“ stays ten thousand",
    nk("0.500")?.value === 0.5 && nk("0.500")?.decimals === 3 && nk("0.001")?.value === 0.001 && nk("0,500")?.value === 0.5 && nk("1.960", "english")?.value === 1.96
    && nk("1,000", "english")?.value === 1000 && nk("1,5", "english")?.value === 1.5 && nk("10.000")?.value === 10000 && nk("10.000", "german")?.decimals === 0 && nk("1.960")?.value === 1960,
    [nk("0.500"), nk("1.960", "english"), nk("1,000", "english"), nk("10.000")]);
  const numTerm = (value: string, language = "german") => ({ label: value, ownerId: "F-alpha", slotType: "number" as const, accept: [{ form: value, origin: "key" as const }], pending: [], number: nk(value, language) ?? undefined });
  const graded = (answer: string, value: string, language?: string) => gradeTerm(answer, numTerm(value, language), { lexicon: LEXICON, cue: "Welchen Wert hat der Kennwert?" });
  check("…so the matcher grades a statistics answer right: key „0.500“ takes „0,5“ and „0.5“, an English „1.960“ takes „1,96“ and „1.96“; a German „10.000“ takes „10000“, not „10“",
    graded("0,5", "0.500").verdict === "correct" && graded("0.5", "0.500").verdict === "correct" && graded("1,96", "1.960", "english").verdict === "correct"
    && graded("1.96", "1.960", "english").verdict === "correct" && graded("10000", "10.000").verdict === "correct" && graded("10", "10.000").refusal === "number",
    [graded("0,5", "0.500"), graded("1,96", "1.960", "english"), graded("10", "10.000")]);
  check("a form code did not ask (forward of a short number key) and an unknown key are warnings, never drafts",
    !by("F-alpha", "forward") && warnings.some((w) => w.includes("F3 forward")) && warnings.some((w) => w.startsWith("CUE F9")), warnings);
  check("answered = the keys the reply wrote a cue for (a draft the checks reject counts; P9d Should 1, changed on purpose: a form not asked too — no `:r1` for it; an unknown key does not)",
    eq([...quickDrafts(reply, input, keyMap, draftCtx()).answered].sort(), ["F1", "F2", "F3", "F4", "S1", "U1", "U2"])
    && eq([...quickDrafts({ cues: [cue("F3", "forward", "Cronbachs Alpha – welcher Wert? Ein Satz.")] }, input, keyMap, draftCtx()).answered], ["F3"]));
  const pf = by("F-pf", "reverse"), pfKey = pf?.draft.secret.family === "reverse_cue" ? pf.draft.secret.key : null;
  check("attribution: persons copied (K-B6), slot type person", pfKey?.slotType === "person" && eq(pfKey.persons, { required: ["Pearson", "Filon"], optional: [] }));
  const set = by("S-sk", "set");
  check("set: members by position with their ACCEPT, ordered, payload count/ordered/complete, the set as primary target",
    set?.draft.secret.family === "set_recall" && eq(set.draft.secret.members.map((m) => [m.label, m.position]), [["Nominalskala", 1], ["Ordinalskala", 2], ["Intervallskala", 3], ["Verhältnisskala", 4]])
    && set.draft.secret.ordered && eq(set.draft.payload, { count: 4, ordered: true, complete: true }) && eq(set.draft.targets.primary, { kind: "set", id: "S-sk" })
    && eq(set.draft.targets.sets, ["S-sk"]) && !set.reasons.length && eq(set.facts, ["F-nom", "F-ord", "F-int", "F-rat"]), set?.reasons);
  const brief = by("C-ans", "study_brief");
  check("study brief: design and result elements (first of each core), the result fact as primary", brief?.draft.secret.family === "forward_cue"
    && eq(brief.draft.secret.elements.map((e) => [e.factIds[0], e.core]), [["F-des", true], ["F-res", true]]) && eq(brief.draft.targets.primary, { kind: "fact", id: "F-res" })
    && brief.draft.form === "study_brief" && !brief.reasons.length, brief?.reasons);
  const core = quickDrafts(reply, input, keyMap, draftCtx()).drafts.find((d) => d.ref === "C-sd" && d.form === "core");
  check("core: the core facts as core elements, the unit as primary and in cores", core?.draft.secret.family === "forward_cue" && core.draft.secret.elements.every((e) => e.core)
    && eq(core.draft.targets.primary, { kind: "core", id: "C-sd" }) && eq(core.draft.targets.cores, ["C-sd"]) && core.draft.form === "core" && !core.reasons.length, core?.reasons);

  const bad = quickDrafts({ cues: [
    cue("F1", "reverse", "Wie heißt die Standardabweichung der Werte?"),
    cue("S1", "set", "Nenne die drei Skalenniveaus."),
    cue("F2", "forward", "Median – was steht dazu in der Vorlesung? Ein Satz."),
  ] }, facts0, keyMap, draftCtx());
  const reasons = (ref: string) => bad.drafts.find((d) => d.ref === ref)?.reasons.join(" | ") ?? "";
  check("the authoring checks reject: a key in the cue, a wrong count and a missing order, a source pointer",
    reasons("F-sd").includes("answer_in_cue") && reasons("S-sk").includes("set_count") && reasons("S-sk").includes("set_order") && reasons("F-md").includes("source_pointer"), bad.drafts.map((d) => d.reasons));
  const twin = { ...LEXICON, terms: [...LEXICON.terms, term("concept:C-sd2", "concept", "C-sd2", "Standardabweichung")] };
  const homonymIn = (unit: string) => quickDrafts({ cues: [cue("F1", "reverse", "Welches Streuungsmaß ist die Quadratwurzel der Varianz?")] }, facts0, keyMap,
    draftCtx({ lexicon: twin, concepts: new Map([...byConcept].map(([id, c]) => [id, id === "C-sd" ? { ...c, name: unit } : c])) })).drafts[0]?.reasons ?? [];
  check("a key another node of the module carries is a homonym (rejected) — P9d Must 5 (a): never a node named as the key's own unit",
    homonymIn("Streuungsmaße").some((r) => r.startsWith("homonym")) && !homonymIn("Standardabweichung").some((r) => r.startsWith("homonym")), [homonymIn("Streuungsmaße"), homonymIn("Standardabweichung")]);

  // closed
  const scope: ClosedTarget[] = [
    { key: "C1", input: { factId: "F-var", format: "sc", candidateIds: [K_COV.id, K_RANGE.id], basisAllowed: null }, fact: VAR, candidates: [K_COV, K_RANGE] },
    { key: "C2", input: { factId: "F-md", format: "statement", candidateIds: [K_MD_DROP.id], basisAllowed: { true: false, candidateIds: [K_MD_DROP.id] } }, fact: MED, candidates: [K_MD_DROP] },
  ];
  const cMap = { C1: "F-var", C2: "F-md", K1: K_COV.id, K2: K_RANGE.id, K3: K_MD_DROP.id, F1: "F-var", F2: "F-cov", F3: "F-range", F4: "F-md" };
  const closedReply = (o: { d2?: { candidate: string; text: string; why: string } | null; basis?: string } = {}) => ({ items: [
    { key: "C1", format: "sc" as const, stem: "Wie heißt die mittlere quadrierte Abweichung der Werte vom Mittelwert?", answer: "Varianz", basis: "", statement: "", correction: "",
      distractors: [{ candidate: "K1", text: "Kovarianz", why: "Kovarianz ist das gemeinsame Streuen zweier Variablen [F2]" }, ...(o.d2 === null ? [] : [o.d2 ?? { candidate: "K2", text: "Spannweite", why: "Die Spannweite ist sehr anfällig für Ausreißer [F3]" }])] },
    { key: "C2", format: "statement" as const, stem: "", answer: "", distractors: [], basis: o.basis ?? "K3", statement: "Der Median ist robust gegenüber Ausreißern.", correction: "Median ist weitgehend robust gegenüber Ausreißern [F4]" },
  ] });
  const cd = closedDrafts(closedReply(), scope, cMap, draftCtx({ taskId: "T-c" }));
  check("closed: answered = the TARGET keys a draft came from; a FORMAT other than asked is none",
    eq([...cd.answered].sort(), ["C1", "C2"]) && closedDrafts({ items: [{ ...closedReply().items[0], format: "statement" }] }, scope, cMap, draftCtx()).answered.size === 0);
  const sc = cd.drafts.find((d) => d.form === "sc"), st = cd.drafts.find((d) => d.form === "statement");
  const opts = sc?.draft.secret.family === "single_choice" ? sc.draft.secret.options : [];
  check("single choice: the key first, one option per candidate with its mutation and source; no reasons for a clean draft",
    eq(opts.map((o) => [o.text, o.correct, o.candidateId, o.mutation, o.source]), [["Varianz", true, null, null, "fact"], ["Kovarianz", false, K_COV.id, "sibling_value", "partner"], ["Spannweite", false, K_RANGE.id, "sibling_value", "partner"]])
    && !sc?.reasons.length && sc?.draft.dedupeKey === "c:sc:F-var:T-c" && sc.draft.promptKey === "concept_closed_author" && sc.checkFamily === "single_choice", sc?.reasons);
  check("WHY lines: the call-local citation stripped; a line within its facts' words kept, a stray one („anfällig für Ausreißer“) replaced by „Laut Folie: …“",
    opts[1]?.whyWrong === "Kovarianz ist das gemeinsame Streuen zweier Variablen" && opts[2]?.whyWrong === "Laut Folie: Spannweite ist die Differenz zwischen Maximum und Minimum", opts.map((o) => o.whyWrong));
  check("citations(): ids resolved through the keyMap, the brackets out", eq(citations("A ist B [F2, F3].", cMap), { text: "A ist B.", factIds: ["F-cov", "F-range"] }));
  check("statement: BASIS K3 → false, qualifier_drop; CORRECTION within the fact kept; the true fact as its reason element",
    st?.draft.secret.family === "statement" && st.draft.secret.verdict === "false" && st.draft.secret.mutation === "qualifier_drop"
    && st.draft.secret.correction.text === "Median ist weitgehend robust gegenüber Ausreißern" && st.draft.secret.elements[0].factIds[0] === "F-md" && !st.reasons.length, st?.reasons);
  const missing = closedDrafts(closedReply({ d2: null }), scope, cMap, draftCtx()).drafts.find((d) => d.form === "sc");
  const foreign = closedDrafts(closedReply({ d2: { candidate: "K7", text: "Modus", why: "…" } }), scope, cMap, draftCtx()).drafts.find((d) => d.form === "sc");
  check("a candidate without its option, and an option from no candidate, are rejected (check 11, K-R10)",
    !!missing?.reasons.some((r) => r.startsWith("closed_count")) && !!foreign?.reasons.some((r) => r.startsWith("closed_source")) && foreign?.draft.secret.family === "single_choice"
    && foreign.draft.secret.options.length === 2, { missing: missing?.reasons, foreign: foreign?.reasons });
  const notAllowed = closedDrafts(closedReply({ basis: "TRUE" }), scope, cMap, draftCtx()).drafts.find((d) => d.form === "statement");
  check("a BASIS outside BASIS_ALLOWED is rejected", !!notAllowed?.reasons.some((r) => r.includes("not allowed")), notAllowed?.reasons);
}

// §4 acceptance
function acceptance() {
  console.log("blind check acceptance");
  const keyMap = { Q1: "I-sd", N1: "concept:C-var", N2: "concept:C-sd", N3: "seed:3:1", "key:F-sd": "N2", F1: "F-sd", F2: "F-md", F3: "F-var" };
  const res = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: null,
    leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o });
  const onlyKey = judgeCandidates(res({ fits: ["N2"] }), REV_SD, keyMap);
  check("candidates: FITS exactly the key → accepted", onlyKey.ok && eq(onlyKey.fits, ["concept:C-sd"]));
  check("…the key and another → rejected naming it (by its label when known, so the re-author learns what else fits); another alone or none → rejected; a key not in the list → rejected",
    !judgeCandidates(res({ fits: ["N2", "N1"] }), REV_SD, keyMap).ok && judgeCandidates(res({ fits: ["N2", "N1"] }), REV_SD, keyMap).reason === "fits: also N1"
    && judgeCandidates(res({ fits: ["N2", "N1"] }), REV_SD, keyMap, (id) => LEXICON.terms.find((t) => t.id === id)?.label).reason === "fits: also Varianz"
    && judgeCandidates(res({ fits: ["N3"] }), REV_SD, keyMap, (id) => LEXICON.terms.find((t) => t.id === id)?.label).reason === "fits: not the key but Standardfehler"
    && !judgeCandidates(res({ fits: ["N3"] }), REV_SD, keyMap).ok && judgeCandidates(res({}), REV_SD, keyMap).reason === "fits: none"
    && !judgeCandidates(res({ fits: ["N2"] }), REV_SD, { ...keyMap, "key:F-sd": "" }).ok);

  const facts = new Map(FACTS.map((f) => [f.id, f]));
  const fwd = stored("I-fwd", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: "…", factIds: ["F-md"], core: true, kind: "fact" }] });
  check("solve: every flag rejects on its own, with its note", ["leak", "compound", "offContext", "ambiguous"].every((k) => {
    const v = judgeSolve(res({ [k]: { yes: true, note: "x" }, uses: ["F2"] }), fwd, keyMap, facts);
    return !v.ok && v.reason?.includes(": x");
  }) && !judgeSolve(res({ leak: null, uses: ["F2"] }), fwd, keyMap, facts).ok);
  check("solve, forward: the answer must use or carry the asked fact", judgeSolve(res({ uses: ["F2"] }), fwd, keyMap, facts).ok
    && judgeSolve(res({ answer: "Er ist robust gegenüber Ausreißern." }), fwd, keyMap, facts).ok && !judgeSolve(res({ answer: "Er teilt die Verteilung.", uses: ["F1"] }), fwd, keyMap, facts).ok);
  const deep = stored("I-deep", "deep", { family: "deep", elements: [], ruleOut: null }, { depth: 3 });
  check("solve, deep: OPERATION must be one of its depth's", judgeSolve(res({ operation: "vignette" }), deep, keyMap, facts).ok && !judgeSolve(res({ operation: "recall" }), deep, keyMap, facts).ok);
  check("solve, statement: the checker's VERDICT must be the key's", judgeSolve(res({ verdict: "false" }), STATEMENT_ITEM, keyMap, facts).ok && !judgeSolve(res({ verdict: "true" }), STATEMENT_ITEM, keyMap, facts).ok
    && !judgeSolve(res({}), STATEMENT_ITEM, keyMap, facts).ok);
  const num = stored("I-num", "reverse_cue", { family: "reverse_cue", key: { label: ".91", ownerId: "F-alpha", slotType: "number", accept: [{ form: ".91", origin: "key" }], pending: [] } }, { text: "Wie hoch ist Cronbachs Alpha der Skala?" });
  check("solve, number key: the answer must grade correct (0,91 = .91)", judgeSolve(res({ answer: "0,91" }), num, keyMap, facts, LEXICON).ok && !judgeSolve(res({ answer: ".81" }), num, keyMap, facts, LEXICON).ok);
  // P8 review C02 / SPEC-05: the blind solver may answer in a sentence with a page citation
  const numNk = stored("I-num2", "reverse_cue", { family: "reverse_cue", key: { label: ".91", ownerId: "F-alpha", slotType: "number", accept: [{ form: ".91", origin: "key" }], pending: [], number: numberKeyOf(ALPHA) ?? undefined } },
    { text: "Wie hoch ist Cronbachs Alpha der Skala?" });
  const solved = (answer: string, item = numNk) => judgeSolve(res({ answer }), item, keyMap, facts, LEXICON).ok;
  check("solve, number key in a sentence: „Cronbachs Alpha beträgt .91 [S. 14].“ and „r = .91 bei n = 120“ pass (the page is no number of its own); a wrong value still rejects",
    solved("Cronbachs Alpha der Skala beträgt .91 [S. 14].") && solved("r = .91 bei n = 120") && solved("Es sind 0,91 (S. 5).") && solved("Cronbachs Alpha beträgt .91 [S. 14].", num)
    && !solved("Cronbachs Alpha beträgt .81 [S. 91].") && !solved("Laut S. 91 ist es hoch.") && judgeSolve(res({ answer: "Es sind .81." }), numNk, keyMap, facts, LEXICON).reason === "answer: not the key");
  const pKey = { label: "p < .05", number: numberKeyOf({ ...ALPHA, value: "p < .05" }) ?? undefined };
  check("…with the key's comparison sign: „p < .05“ is solved by „Signifikant heißt p < .05.“, never by „p > .05“; a range key by carrying it („1 bis 3“)",
    solvesNumberKey("Signifikant heißt p < .05.", pKey) && !solvesNumberKey("Signifikant heißt p > .05.", pKey) && solvesNumberKey("Meist liegen 1 bis 3 Faktoren vor.", { label: "1 bis 3" })
    && !solvesNumberKey("Meist 2 bis 4.", { label: "1 bis 3" }));
  const list = stored("I-set", "set_recall", { family: "set_recall", ordered: true, members: [NOM, ORD, INT, RAT].map((m, i) => ({ label: m.subject, accept: m.accept, position: i + 1, factId: m.id })) });
  check("solve, list: the answer must recall the list (an intrusion or a missing member rejects)",
    judgeSolve(res({ answer: "Nominalskala, Ordinalskala, Intervallskala, Verhältnisskala" }), list, keyMap, facts, LEXICON).ok
    && !judgeSolve(res({ answer: "Nominalskala, Ordinalskala, Intervallskala" }), list, keyMap, facts, LEXICON).ok
    && !judgeSolve(res({ answer: "Nominalskala, Ordinalskala, Median, Verhältnisskala" }), list, keyMap, facts, LEXICON).ok);

  const letters = optionLetters("I-sc", 3);
  const oMap = Object.fromEntries(letters.map(([l, i]) => [`Q1:${l}`, String(i)]));
  const L = (i: number) => letters.find(([, x]) => x === i)?.[0] as string;
  const judged = (m: Record<number, "true" | "false" | "unclear">) => res({ options: Object.fromEntries(Object.entries(m).map(([i, j]) => [L(Number(i)), { judgement: j, reason: "" }])) });
  check("options, context: exactly one true and it is the key", judgeOptions(judged({ 0: "true", 1: "false", 2: "false" }), SC_ITEM, oMap, "Q1", "context").ok
    && !judgeOptions(judged({ 0: "true", 1: "true", 2: "false" }), SC_ITEM, oMap, "Q1", "context").ok && !judgeOptions(judged({ 0: "false", 1: "true", 2: "false" }), SC_ITEM, oMap, "Q1", "context").ok
    && !judgeOptions(judged({ 0: "unclear", 1: "false", 2: "false" }), SC_ITEM, oMap, "Q1", "context").ok);
  const lectureOnly = judgeOptions(judged({ 0: "false", 1: "false", 2: "unclear" }), SC_ITEM, oMap, "Q1", "world");
  check("options, world: a distractor true rejects; the key false keeps it, „Laut Vorlesung“; unclear is no objection",
    !judgeOptions(judged({ 0: "true", 1: "true", 2: "false" }), SC_ITEM, oMap, "Q1", "world").ok && lectureOnly.ok && lectureOnly.lectureOnly
    && judgeOptions(judged({ 0: "unclear", 1: "false", 2: "false" }), SC_ITEM, oMap, "Q1", "world").ok);
  check("options: an option left unjudged rejects", !judgeOptions(judged({ 0: "true", 1: "false" }), SC_ITEM, oMap, "Q1", "context").ok);
  const lines = checkCandidates([{ itemId: "I-sd", key: SD_KEY, definition: SD.text }], LEXICON.terms, new Map(), "seed");
  check("checkCandidates: the key merges its concept and its fact key; other slot types out; the key line carries its definition",
    lines.filter((l) => l.label === "Standardabweichung").length === 1 && eq(lines.find((l) => l.label === "Standardabweichung")?.ownerIds, ["F-sd", "C-sd"])
    && !lines.some((l) => l.label === "Pearson & Filon") && lines.find((l) => l.label === "Standardabweichung")?.definition === SD.text, lines.map((l) => [l.label, l.ownerIds]));
}

// §5 rejection loop
function rejectionLoop() {
  console.log("rejection loop (K-R8)");
  const setItem = { id: "I-set", dedupeKey: "q:set:S-sk:T-q", text: "Nenne die drei Skalenniveaus.", lectureId: "L1", authorTaskId: "T-q", targets: targetsOf({ facts: ["F-nom", "F-ord"], sets: ["S-sk"] }) };
  const rev = rejectedOf({ id: "I-sd", dedupeKey: "q:reverse:F-sd:T-q", text: "Wie heißt die Standardabweichung?", lectureId: "L1", authorTaskId: "T-q", targets: targetsOf({ facts: ["F-sd"] }) }, "answer_in_cue: standa…");
  const set = rejectedOf(setItem, "set_count: 3 ≠ 4");
  const sc = rejectedOf({ ...setItem, id: "I-sc", dedupeKey: "c:sc:F-var:T-c", authorTaskId: "T-c" }, "fits: also N1");
  check("rejectedOf reads ref and form from the dedupe key; a list's mark goes on its members; other authors' items are none",
    rev?.ref === "F-sd" && rev.form === "reverse" && eq(rev.facts, ["F-sd"]) && rev.role === "author_quick" && eq(set?.facts, ["F-nom", "F-ord"]) && sc?.role === "author_closed"
    && sc.ref === "F-var" && rejectedOf({ ...setItem, dedupeKey: "d:C-sd:2:x" }, "x") === null);
  if (!rev || !set || !sc) return;
  const origin = { key: "chk:qa:F-sd-C-sd:candidates:0", priorityClass: 1, priority: 70 };
  const closedInputs = new Map([["T-c", { targets: [{ factId: "F-var", format: "sc" as const, candidateIds: [K_COV.id, K_RANGE.id], basisAllowed: null }] }]]);
  const first = planRejections([{ ...rev, count: 1 }, { ...set, count: 1 }, { ...sc, count: 1 }], origin, closedInputs);
  const qa = first.followUps.find((t) => t.role === "author_quick"), cl = first.followUps.find((t) => t.role === "author_closed");
  const qIn = qa?.input as unknown as QuickTaskInput | undefined, cIn = cl?.input as unknown as ClosedTaskInput | undefined;
  check("a first rejection → ONE re-author per lecture with the reason (the form's ref in its list), none unsuitable",
    !first.unsuitable.length && qa?.key === `qa:redo:${origin.key}` && eq(qIn?.factIds, ["F-sd"]) && eq(qIn?.setIds, ["S-sk"])
    && eq(qIn?.redo?.map((r) => [r.ref, r.form, r.reason]), [["F-sd", "reverse", "answer_in_cue: standa…"], ["S-sk", "set", "set_count: 3 ≠ 4"]])
    && qa.groupKey === "quick" && qa.priorityClass === 1 && qa.priority === 70, qa);
  check("…a closed re-author carries the original target (candidates, bases) from its author task",
    cl?.key === `cl:redo:${origin.key}` && eq(cIn?.targets, closedInputs.get("T-c")?.targets) && cIn?.redo?.[0].reason === "fits: also N1");
  const second = planRejections([{ ...rev, count: 2 }, { ...set, count: 3 }, { ...sc, count: 2 }], origin, closedInputs);
  check("a second rejection → the form unsuitable on its facts (a list on every member), no re-author",
    !second.followUps.length && eq(second.unsuitable, [{ factId: "F-sd", form: "reverse" }, { factId: "F-nom", form: "set" }, { factId: "F-ord", form: "set" }, { factId: "F-var", form: "sc" }]));
  check("a closed rejection whose author input is gone gets no re-author", !planRejections([{ ...sc, count: 1 }], origin, new Map()).followUps.length);
}

// §6 P8b
async function p8b() {
  console.log("P8b: list members, KEY_ALT, a forward card for a key that is no term");
  const res = (o: Partial<CheckResult>): CheckResult => ({ key: "Q1", fits: [], why: "", answer: "", verdict: null, uses: [], operation: null,
    leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {}, ...o });

  // members
  check("memberLabelOf: a member's SUBJECT whatever side its TYPE keys (an empty VALUE, a feature in VALUE); the key side only without a SUBJECT",
    memberLabelOf(B_NOM) === "Nominalskala" && memberLabelOf(B_ORD) === "Ordinalskala" && memberLabelOf(NOM) === "Nominalskala" && memberLabelOf({ ...B_ORD, subject: "-" }) === "Rangordnung ohne gleiche Abstände");
  check("…never a pronoun SUBJECT, never a claim (review IQ-2: the run's „It“, „Technology“): „Sie – sind – normalverteilt“ and an assumption about „Die Residuen“ name nothing; a pronoun's feature member keeps its key side",
    memberLabelOf(A_NORM) === "" && memberLabelOf(A_IND) === "" && memberLabelOf({ ...A_NORM, type: "property" }) === "normalverteilt" && memberLabelOf({ ...B_ORD, subject: "Was zählt" }) === "Rangordnung ohne gleiche Abstände"
    && !askableMembers(ASSUMPTIONS.members).length && !askableMembers([B_ORD, { ...B_ORD, id: "F-b-ord2", value: "gleiche Abstände" }]).length && askableMembers([B_NOM, B_ORD]).length === 2);
  check("memberAcceptOf: the label as the key; a subject-keyed member keeps its page forms, a value-keyed one never its VALUE's forms",
    eq(memberAcceptOf(B_ORD), [{ form: "Ordinalskala", origin: "key" }]) && eq(memberAcceptOf(B_NOM), [{ form: "Nominalskala", origin: "key" }])
    && eq(memberAcceptOf({ ...NOM, accept: [{ form: "Nominalskala", origin: "key" }, { form: "Nominalniveau", origin: "page" }] }), [{ form: "Nominalskala", origin: "key" }, { form: "Nominalniveau", origin: "page" }]));
  const aliased = { ...B_NOM, accept: [{ form: "-", origin: "key" as const }, { form: "Nominalniveau", origin: "page" as const }] };
  const aliasSecret = { ordered: false, members: [aliased, B_ORD].map((m, i) => ({ label: memberLabelOf(m), accept: memberAcceptOf(m), position: i + 1, factId: m.id })) };
  check("…a value-keyed member keeps its ALSO_CALLED page forms, the names of its SUBJECT (review CR-6): „Nominalniveau“ passes gradeSet",
    eq(memberAcceptOf(aliased), [{ form: "Nominalskala", origin: "key" }, { form: "Nominalniveau", origin: "page" }]) && gradeSet("Nominalniveau, Ordinalskala", aliasSecret, { lexicon: LEXICON }).verdict === "correct");
  const assCompose = () => io.quick.compose(ctxOf(), taskOf("qa:ass", "author_quick", { lectureId: "L1", factIds: [], setIds: ["S-ass"], studyIds: [], coreIds: [] } as QuickTaskInput));
  check("…a list of claims is never shown for recall (nothing left to write), and its draft is refused", await throwsAsync(assCompose)
    && quickDrafts({ cues: [{ key: "S1", form: "set", text: "Nenne die zwei Annahmen der Regression.", alt: [] }] }, { lectureId: "L1", factIds: [], setIds: ["S-ass"], studyIds: [], coreIds: [] },
      { L1: "L1", S1: "S-ass" }, draftCtx({ sets: new Map([["S-ass", ASSUMPTIONS]]) })).warnings.some((w) => w.includes("set gone or form not asked")));

  // the round trip of a list: compose → scripted reply → parse → drafts → stored row → blind solve
  const input: QuickTaskInput = { lectureId: "L1", factIds: [], setIds: ["S-built"], studyIds: [], coreIds: [] };
  const task = taskOf("qa:built", "author_quick", input);
  const call = await io.quick.compose(ctxOf(), task);
  const COUNT_WORDS: Record<string, string> = { 2: "zwei", 3: "drei", 4: "vier" };
  const scripted = [...texts(call).join("\n").matchAll(/===SET_START===\nSET: (S\d+)\nTITLE: ([^\n]+)\nORDERED: (yes|no)\nCOUNT: ([^\n]+)/g)].map(([, key, title, ordered, count]) =>
    ["===CUE_START===", `FOR: ${key}`, "FORM: set", `TEXT: Nenne die ${COUNT_WORDS[count] ?? ""} ${title}${ordered === "yes" ? " in der richtigen Reihenfolge" : ""}.`, "ALT: -", "KEY_ALT: -", "===CUE_END==="].join("\n")).join("\n");
  const parsed = io.quick.parse(scripted, task);
  const sets = await reads.sets("u1", input.setIds);
  const built = quickDrafts(parsed.value, input, call.keyMap ?? {}, draftCtx({ sets: new Map(sets.map((x) => [x.id, x])) }));
  const draft = built.drafts[0];
  const row = JSON.parse(JSON.stringify(draft?.draft.secret ?? null)) as ItemSecret | null;   // what upsertDrafts stores
  const members = row?.family === "set_recall" ? row.members : [];
  check("round trip: the scripted reply parses, the list draft passes the authoring checks",
    parsed.ok && built.drafts.length === 1 && !draft.reasons.length && draft.draft.text === "Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", { parsed: parsed.warnings, reasons: draft?.reasons, warnings: built.warnings });
  check("…the stored row keeps all four members by name and position, each accepting its name only — never '' (the first Abo run), never a feature",
    eq(members.map((m) => [m.label, m.position, m.factId]), [["Nominalskala", 1, "F-b-nom"], ["Ordinalskala", 2, "F-b-ord"], ["Intervallskala", 3, "F-b-int"], ["Verhältnisskala", 4, "F-b-rat"]])
    && members.every((m) => eq(m.accept, [{ form: m.label, origin: "key" }])) && row?.family === "set_recall" && row.ordered, members);
  const item = stored("I-built", "set_recall", row as ItemSecret, { conceptId: "C-sk", text: draft.draft.text, targets: draft.draft.targets, dedupeKey: draft.draft.dedupeKey });
  const checkIO = itemsIO({ ...reads, items: async (_u, ids) => [item].filter((i) => ids.includes(i.id)) });
  const solveCall = await checkIO.check.compose(ctxOf(), taskOf("chk:built", "item_check", { mode: "solve", itemIds: ["I-built"], purpose: "draft" } as ItemCheckTaskInput));
  check("…the blind solve sees the list by its name in the CONTEXT and never its key",
    texts(solveCall)[1].includes("Skalenniveaus · 1. Nominalskala") && !texts(solveCall).join().includes("\"accept\""), texts(solveCall)[1]);
  const facts = new Map(FACTS.map((f) => [f.id, f]));
  const solved = (answer: string) => judgeSolve(res({ answer }), item, solveCall.keyMap ?? {}, facts, LEXICON);
  check("…and the solver's list passes gradeSet: the four names in order pass; the features, a missing member or the wrong order do not",
    solved("Nominalskala, Ordinalskala, Intervallskala, Verhältnisskala").ok && !solved("Rangordnung ohne gleiche Abstände, gleiche Abstände mit natürlichem Nullpunkt").ok
    && !solved("Nominalskala, Ordinalskala, Verhältnisskala").ok && !solved("Ordinalskala, Nominalskala, Intervallskala, Verhältnisskala").ok, solved("Nominalskala, Ordinalskala, Intervallskala, Verhältnisskala"));

  // KEY_ALT
  const en = { ...LECTURE, language: "english" };
  const fInput: QuickTaskInput = { lectureId: "L1", factIds: ["F-se"], setIds: [], studyIds: [], coreIds: [] };
  const fTask = taskOf("qa:se", "author_quick", fInput);
  const fCall = await io.quick.compose(ctxOf(), fTask);
  const reply = (keyAlt: string, text = "Wie heißt die Streuung der Stichprobenverteilung des Mittelwerts?") => io.quick.parse(
    ["===CUE_START===", "FOR: F1", "FORM: reverse", `TEXT: ${text}`, "ALT: -", `KEY_ALT: ${keyAlt}`, "===CUE_END==="].join("\n"), fTask).value;
  const keyOf = (keyAlt: string, lecture = en, text?: string) => {
    const b = quickDrafts(reply(keyAlt, text), fInput, fCall.keyMap ?? {}, draftCtx({ lecture }));
    const d = b.drafts[0], sec = JSON.parse(JSON.stringify(d?.draft.secret ?? null)) as ItemSecret | null;
    return { key: sec?.family === "reverse_cue" ? sec.key : null, reasons: d?.reasons ?? [], warnings: b.warnings };
  };
  const se = keyOf("Standardfehler");
  check("KEY_ALT across languages (English deck, German request): stored on the key as keyAlt, never an ACCEPT form; a seed term it names is the key's own word (no homonym, no screen)",
    se.key?.keyAlt === "Standardfehler" && se.key.label === "standard error" && !se.key.accept.some((a) => a.form === "Standardfehler") && !se.reasons.length && !se.warnings.length, se);
  const cue = "Wie heißt die Streuung der Stichprobenverteilung des Mittelwerts?";
  const graded = (answer: string) => (se.key ? gradeTerm(answer, se.key, { lexicon: LEXICON, cue }).verdict : null);
  check("…graded like the key: „Standardfehler“, „standard error“ and a typo of either pass; „Standardabweichung“ does not",
    graded("Standardfehler") === "correct" && graded("standard error") === "correct" && graded("Standardfeler") === "correct" && graded("Standardabweichung") !== "correct",
    ["Standardfehler", "standard error", "Standardfeler", "Standardabweichung"].map(graded));
  const lines = se.key ? checkCandidates([{ itemId: "I-se", key: se.key, definition: SE_EN.text }], LEXICON.terms, new Map(), "seed") : [];
  check("…folded into the key's candidate line: the seed „Standardfehler“ is the key, never a rival the blind check could name",
    lines.filter((l) => ["standard error", "Standardfehler"].includes(l.label)).length === 1 && lines.find((l) => l.label === "standard error")?.ownerIds.includes("seed:standardfehler") === true,
    lines.map((l) => [l.label, l.ownerIds]));
  const same = keyOf("Standardfehler", LECTURE);
  check("…the same language changes nothing: no keyAlt, a warning", same.key?.keyAlt === undefined && same.warnings.some((w) => w.includes("share german")) && !same.reasons.length, same);
  const rival = keyOf("Varianz");
  check("…a KEY_ALT naming another node of the module is screened out (check 9), with a warning, never a rejection",
    rival.key?.keyAlt === undefined && rival.warnings.some((w) => w.includes("screened: other_term")) && !rival.reasons.length, rival);
  check("…its own spelling or „-“ is none", keyOf("Standard Error").key?.keyAlt === undefined && keyOf("-").key?.keyAlt === undefined && !keyOf("-").warnings.length);
  check("…a cue naming the KEY_ALT leaks the key (check 1)", keyOf("Standardfehler", en, "Wie heißt der Standardfehler einer Stichprobenverteilung?").reasons.some((r) => r.startsWith("answer_in_cue")));

  // a forward card standing in for a reverse one (quick author rule 2)
  const oInput: QuickTaskInput = { lectureId: "L1", factIds: ["F-phrase"], setIds: [], studyIds: [], coreIds: [] };
  const oMap = { L1: "L1", F1: "F-phrase" };
  const fwdCue = { key: "F1", form: "forward" as const, text: "Befunde aus Laborexperimenten – was gilt für ihre Generalisierbarkeit? Ein Satz.", alt: [] };
  const standIn = quickDrafts({ cues: [fwdCue] }, oInput, oMap, draftCtx());
  const sd = standIn.drafts[0];
  check("a key that is no term (a short VALUE phrase) asks reverse only; a forward card in its place is drafted, its element the statement, the fact answered",
    eq(cueFormsFor(PHRASE), ["reverse"]) && sd?.form === "forward" && sd.draft.secret.family === "forward_cue"
    && eq(sd.draft.secret.elements.map((e) => e.text), ["Befunde aus Laborexperimenten sind nur begrenzt übertragbar"]) && !sd.reasons.length && standIn.answered.has("F1"), { sd: sd?.reasons, w: standIn.warnings });
  const both = quickDrafts({ cues: [{ ...fwdCue, form: "reverse", text: "Inwieweit gelten Befunde aus Laborexperimenten auch im Alltag?" }, fwdCue] }, oInput, oMap, draftCtx());
  check("…it replaces the reverse card, never joins it: with a reverse card in the reply the forward one is not asked (the reverse one is rejected: its key is no term); a number key never gets one",
    eq(both.drafts.map((d) => d.form), ["reverse"]) && both.warnings.some((w) => w.includes("F1 forward: form not asked")) && both.drafts[0].reasons.some((r) => r.startsWith("key_not_term")), both.drafts[0]?.reasons);
  check("…its re-author asks forward again; once forward is unsuitable, never",
    eq(cueFormsFor(PHRASE, ["forward"]), ["forward"]) && eq(cueFormsFor({ ...PHRASE, unsuitable: ["forward"] }, ["forward"]), []) && eq(cueFormsFor(ALPHA, ["forward"]), []));
  const termFwd = quickDrafts({ cues: [{ key: "F1", form: "forward", text: "Ungleiche Residuenvarianzen – wie heißen sie? Ein Satz.", alt: [] }] },
    { ...oInput, factIds: ["F-termv"] }, { L1: "L1", F1: "F-termv" }, draftCtx());
  const termRev = quickDrafts({ cues: [{ key: "F1", form: "reverse", text: "Wie nennt man ungleiche Varianzen der Residuen?", alt: [] }] }, { ...oInput, factIds: ["F-termv"] }, { L1: "L1", F1: "F-termv" }, draftCtx());
  check("…never for a key code sees as a term (review CR-8: a VALUE its RELATION names, „Heteroskedastizität“): the forward card is not taken, the reverse one stays open and passes (P9d Should 1: F1 counts as answered, no `:r1`)",
    eq(cueFormsFor(TERM_VALUE), ["reverse"]) && !termFwd.drafts.length && termFwd.warnings.some((w) => w.includes("is a term")) && termFwd.answered.has("F1")
    && termRev.drafts[0]?.form === "reverse" && !termRev.drafts[0].reasons.length, { fwd: termFwd.warnings, rev: termRev.drafts[0]?.reasons });

  // a scope in the QUALIFIER (review IQ-3)
  const scoped = quickDrafts({ cues: [{ key: "F1", form: "forward", text: "Wahrscheinlichkeit – was drückt sie aus bayesianischer Sicht aus? Ein Satz.", alt: [] }] },
    { ...oInput, factIds: ["F-scope"] }, { L1: "L1", F1: "F-scope" }, draftCtx()).drafts[0];
  const unscoped = quickDrafts({ cues: [{ key: "F1", form: "forward", text: "Wahrscheinlichkeit – was drückt sie aus bayesianischer Sicht aus? Ein Satz.", alt: [] }] },
    { ...oInput, factIds: ["F-scope"] }, { L1: "L1", F1: "F-scope" }, draftCtx({ facts: new Map([...byFact, ["F-scope", { ...SCOPED, qualifier: "gestützt auf bayesianische Evidenz" }]]) })).drafts[0];
  check("a scope stays in the fact's line, never a core element of its own, and the forward card may name it; a qualifier that is no scope nor condition still leaks",
    scoped?.draft.secret.family === "forward_cue" && eq(scoped.draft.secret.elements.map((e) => [e.text, e.core]), [["Wahrscheinlichkeit ist ein Grad subjektiver Überzeugung (aus bayesianischer Sicht)", true]])
    && !scoped.reasons.length && !!unscoped?.reasons.some((r) => r.startsWith("answer_in_cue")), { scoped: scoped?.reasons, unscoped: unscoped?.reasons });

  // KEY_ALT against an English deck's lexicon (review CR-1): only the key's seed twin
  const enCtx = draftCtx({ lecture: en, lexicon: EN_LEXICON });
  const enKey = (keyAlt: string) => {
    const b = quickDrafts(reply(keyAlt), fInput, fCall.keyMap ?? {}, enCtx);
    const sec = b.drafts[0]?.draft.secret;
    return { key: sec?.family === "reverse_cue" ? sec.key : null, warnings: b.warnings, reasons: b.drafts[0]?.reasons ?? [] };
  };
  const twin = enKey("Standardfehler"), others = ["Standardabweichung", "Varianz", "Konfidenzintervall", "Teststärke"].map(enKey);
  check("an English deck with German seeds: the key's twin „Standardfehler“ is kept and grades correct; another seed („Standardabweichung“, „Varianz“ …) is dropped with a warning and grades wrong",
    twin.key?.keyAlt === "Standardfehler" && !twin.warnings.length && gradeTerm("Standardfehler", twin.key, { lexicon: EN_LEXICON, cue }).verdict === "correct"
    && gradeTerm("Standardabweichung", twin.key, { lexicon: EN_LEXICON, cue }).verdict !== "correct"
    && others.every((o) => o.key?.keyAlt === undefined && o.warnings.some((w) => w.includes("screened: other_term")) && !o.reasons.length), [twin, ...others].map((o) => [o.key?.keyAlt, o.warnings]));
  const para = enKey("der Standardfehler des Mittelwerts über viele Stichproben");
  check("…a paraphrase KEY_ALT (> 4 content words) is dropped with a warning, never a key_not_term (review CR-7)",
    para.key?.keyAlt === undefined && para.warnings.some((w) => w.includes("a paraphrase")) && !para.reasons.length, para);

  // a set cue's KEY_ALT across languages (review CR-2): compose → scripted reply → parse → drafts → stored row → gradeSet
  const lInput: QuickTaskInput = { lectureId: "L1", factIds: [], setIds: ["S-lm"], studyIds: [], coreIds: [] };
  const lTask = taskOf("qa:lm", "author_quick", lInput);
  const lCall = await io.quick.compose(ctxOf(), lTask);
  const lMembers = /MEMBERS: ([^\n]+)/.exec(texts(lCall)[1])?.[1] ?? "";
  const lReply = (alts: string) => io.quick.parse(["===CUE_START===", "FOR: S1", "FORM: set", "TEXT: Nenne die vier levels of measurement in der richtigen Reihenfolge.", "ALT: -", `KEY_ALT: ${alts}`, "===CUE_END==="].join("\n"), lTask).value;
  const lCtx = draftCtx({ lecture: en, lexicon: EN_LEXICON, sets: new Map([["S-lm", LEVELS]]) });
  const lBuilt = quickDrafts(lReply("Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala"), lInput, lCall.keyMap ?? {}, lCtx);
  const lRow = JSON.parse(JSON.stringify(lBuilt.drafts[0]?.draft.secret ?? null)) as ItemSecret | null;
  const lSecret = lRow?.family === "set_recall" ? lRow : null;
  check("a list of an English deck: MEMBERS in order, one German name per member kept as its keyAlt; „Nominalskala“ counts for „nominal scale“ in gradeSet, English and mixed answers too",
    lMembers === "nominal scale ; ordinal scale ; interval scale ; ratio scale" && !lBuilt.drafts[0]?.reasons.length && !lBuilt.warnings.length
    && eq(lSecret?.members.map((m) => [m.label, m.keyAlt]), [["nominal scale", "Nominalskala"], ["ordinal scale", "Ordinalskala"], ["interval scale", "Intervallskala"], ["ratio scale", "Verhältnisskala"]])
    && !!lSecret && gradeSet("Nominalskala, Ordinalskala, Intervallskala, Verhältnisskala", lSecret, { lexicon: EN_LEXICON }).verdict === "correct"
    && gradeSet("nominal scale, Ordinalskala, interval scale, ratio scale", lSecret, { lexicon: EN_LEXICON }).verdict === "correct"
    && gradeSet("Ordinalskala, Nominalskala, Intervallskala, Verhältnisskala", lSecret, { lexicon: EN_LEXICON }).verdict !== "correct", { m: lMembers, r: lBuilt.drafts[0]?.reasons, w: lBuilt.warnings, s: lSecret?.members });
  const short = quickDrafts(lReply("Nominalskala ; Ordinalskala"), lInput, lCall.keyMap ?? {}, lCtx), dashed = quickDrafts(lReply("Nominalskala ; - ; Intervallskala ; Verhältnisskala"), lInput, lCall.keyMap ?? {}, lCtx);
  const sameLang = quickDrafts(lReply("Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala"), lInput, lCall.keyMap ?? {}, draftCtx({ sets: new Map([["S-lm", LEVELS]]), lexicon: EN_LEXICON }));
  const namesOf = (b: typeof short) => { const x = b.drafts[0]?.draft.secret; return x?.family === "set_recall" ? x.members.map((m) => m.keyAlt ?? null) : null; };
  check("…a count other than the members' keeps none (a warning); „-“ keeps that member without; the same language keeps none; a set cue naming a translated member leaks",
    eq(namesOf(short), [null, null, null, null]) && short.warnings.some((w) => w.includes("2 names for 4 members")) && eq(namesOf(dashed), ["Nominalskala", null, "Intervallskala", "Verhältnisskala"])
    && eq(namesOf(sameLang), [null, null, null, null]) && sameLang.warnings.some((w) => w.includes("share german"))
    && quickDrafts({ cues: [{ ...lReply("Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala").cues[0], text: "Nenne nach der Nominalskala die übrigen drei levels of measurement in der richtigen Reihenfolge." }] },
      lInput, lCall.keyMap ?? {}, lCtx).drafts[0]?.reasons.some((r) => r.startsWith("answer_in_cue")) === true, [short.warnings, dashed.warnings, sameLang.warnings]);
}

async function main() {
  drafts();
  acceptance();
  rejectionLoop();
  await p8b();
  finish("test-team-items-drafts.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
