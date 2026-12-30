// @suite teamitemsio
// Konzept-Lernen team engine — set members inside the budget (P9c, the FID-5 decision) through the item roles' code, pure (no database, no model).
// Fourth file of `npm run test:teamitemsio`; fixtures: tests/team-items-fixtures.ts; the memory side of a member's cue: tests/test-concept-items-p9c.ts.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „FID-5 decision“, build list items 8–10):
 *   §1 names: a SUBJECT every member shares names the set, so its members are their VALUEs
 *      (`memberNamesOf`) — without it the Hämatologie replay's example and cause lists had no
 *      askable member and their T1 set rows could never be served; one term's features stay unnamed.
 *   §2 the list draft and the quick composer's MEMBERS: labels and ACCEPT by those names — never the set's
 *      name as a member's form, and the author's KEY_ALT translates the members, not the set's name.
 *   §3 booking: a member without a row of its own (a bare list element of a set he recalls by name)
 *      books its cue and closed items on the set row (`bookingOf`); a claim member, a member of a set
 *      of claims, a set left with one askable member and a fact without a set keep their own row.
 *   §4 the blind solver asks every member (`o.strict`), while his answer may miss one of 5.
 */
// SECTIONS (grep "^// §"):
//   §1 names · §2 the list draft · §3 booking · §4 the blind solver

import type { CheckResult, ClosedReply, QuickReply } from "../src/lib/quiz/team-items-parse";
import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import { gradeSet } from "../src/lib/concepts/concept-keyed-grade";
import { memberAcceptOf, memberLabelOf, memberNamesOf } from "../src/lib/concepts/concept-item-terms";
import { askableMembers, bookingOf, type ItemFact, type ItemSet, type QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { itemsIO, type ClosedTarget } from "../src/lib/quiz/team-items-io";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import { closedDrafts } from "../src/lib/team/team-item-closed";
import { judgeSolve } from "../src/lib/team/team-item-acceptance";
import {
  A_IND, A_NORM, B_NOM, B_ORD, FACTS, NOM, ORD, PAGES, SCALES, SD, VAR, byConcept, byFact, check, concept, ctxOf, draftCtx, eq, fact, finish, reads, stored, taskOf, texts,
} from "./team-items-fixtures";

const cue = (key: string, form: QuickReply["cues"][number]["form"], text: string): QuickReply["cues"][number] => ({ key, form, text, alt: [] });

// ── fixtures of this file (statistics only)
/** A list whose builder wrote the list's name in every SUBJECT (the shape the Hämatologie run's example lists had: the list's name in SUBJECT, the member in VALUE — here „Lagemaße: Median“): its members are the VALUEs. */
const lage = (id: string, value: string, pos: number, o: Partial<ItemFact> = {}) => fact(id, {
  conceptId: "C-lage", type: "example", facet: "properties", setId: "S-lage", pos, subject: "Lagemaße", relation: "–", value, keySlot: "value", page: 13,
  accept: [{ form: value, origin: "key" }], anchor: `Lagemaße: ${value}`, ...o,
});
const L_MD = lage("F-l-md", "Median", 1, { accept: [{ form: "Median", origin: "key" }, { form: "Lagemaße", origin: "page" }, { form: "Zentralwert", origin: "verified_equiv" }] });
const L_MO = lage("F-l-mo", "Modus", 2), L_MW = lage("F-l-mw", "Mittelwert", 3);
const LAGE: ItemSet = { id: "S-lage", conceptId: "C-lage", name: "Lagemaße", ordered: false, size: 3, status: "complete", anchor: "Lagemaße", page: 13, members: [L_MD, L_MO, L_MW] };
/** One term's features under a shared SUBJECT: no names to recall. */
const feature = (id: string, value: string, pos: number) => fact(id, { conceptId: "C-ord", type: "property", facet: "properties", setId: "S-feat", pos, subject: "Ordinalskala",
  relation: "hat", value, keySlot: "value", page: 13 });
const FEATURES = [feature("F-o1", "eine Rangordnung", 1), feature("F-o2", "keine gleichen Abstände", 2)];
const LAGE_FACTS = [...FACTS, L_MD, L_MO, L_MW];
const lageCtx = () => draftCtx({
  facts: new Map([...byFact, ...LAGE.members.map((m) => [m.id, m] as [string, ItemFact])]), conceptFacts: LAGE_FACTS, sets: new Map([["S-sk", SCALES], ["S-lage", LAGE]]),
  concepts: new Map([...byConcept, ["C-lage", concept("C-lage", "Lagemaße")]]), pages: new Map([...PAGES, ["S1|13", "Lagemaße: Median, Modus, Mittelwert"]]),
});

// §1 names
function names() {
  console.log("P9c: member names within a set");
  check("a SUBJECT every member shares names the set: each member is labelled by its VALUE (a value key and a subject key alike)",
    eq(memberNamesOf(LAGE.members), ["Median", "Modus", "Mittelwert"].map((label) => ({ side: "value", label })))
    && eq(memberNamesOf(LAGE.members.map((m) => ({ ...m, keySlot: "subject" }))).map((n) => n.label), ["Median", "Modus", "Mittelwert"]));
  check("…alone a member keeps its own name (`memberLabelOf`, and a set of one shares nothing)",
    memberLabelOf(L_MD) === "Lagemaße" && eq(memberNamesOf([L_MD]), [{ side: "subject", label: "Lagemaße" }]));
  check("…members with names of their own keep them; one other SUBJECT breaks the sharing",
    eq(memberNamesOf(SCALES.members).map((n) => n.label), ["Nominalskala", "Ordinalskala", "Intervallskala", "Verhältnisskala"])
    && eq(memberNamesOf([L_MD, { ...L_MO, subject: "Streuungsmaße" }]).map((n) => n.side), ["subject", "subject"]));
  check("…one term's features („Ordinalskala: eine Rangordnung“, a VALUE that is no name) stay unnamed: no askable member",
    eq(memberNamesOf(FEATURES).map((n) => n.label), ["Ordinalskala", "Ordinalskala"]) && askableMembers(FEATURES).length === 0);
  check("askableMembers reads the set's names: the three Lagemaße are askable (before P9c: none, one shared label)",
    eq(askableMembers(LAGE.members).map((m) => m.id), ["F-l-md", "F-l-mo", "F-l-mw"]) && eq(askableMembers([L_MD, { ...L_MO, teachable: false }, L_MW]).map((m) => m.id), ["F-l-md", "F-l-mw"]));
}

// §2 the list draft
async function listDraft() {
  console.log("P9c: the list draft by the set's names");
  const input: QuickTaskInput = { lectureId: "L1", factIds: [], setIds: ["S-lage"], studyIds: [], coreIds: [] };
  const built = quickDrafts({ cues: [cue("S1", "set", "Nenne die drei Lagemaße.")] }, input, { S1: "S-lage" }, lageCtx());
  const d = built.drafts[0];
  const secret = d?.draft.secret.family === "set_recall" ? d.draft.secret : null;
  check("the draft asks the three members by their VALUEs, targets the set and passes the authoring checks",
    eq(secret?.members.map((m) => [m.label, m.factId]), [["Median", "F-l-md"], ["Modus", "F-l-mo"], ["Mittelwert", "F-l-mw"]]) && !d.reasons.length
    && eq(d.draft.targets.primary, { kind: "set", id: "S-lage" }) && eq(d.draft.payload, { count: 3, ordered: false, complete: true }), { reasons: d?.reasons, warnings: built.warnings });
  check("…ACCEPT: the label and a value key's verified equivalent — never the set's name, which the member's page form carries",
    eq(secret?.members[0].accept, [{ form: "Median", origin: "key" }, { form: "Zentralwert", origin: "verified_equiv" }])
    && !secret?.members.some((m) => m.accept.some((a) => a.form === "Lagemaße"))
    && eq(memberAcceptOf(L_MD).map((a) => a.form), ["Lagemaße"]) && eq(memberAcceptOf(L_MD, memberNamesOf(LAGE.members)[0]).map((a) => a.form), ["Median", "Zentralwert"]));
  const lageIO = itemsIO({ ...reads, sets: async (_u, ids) => [LAGE].filter((x) => ids.includes(x.id)), conceptFacts: async (_u, ids) => LAGE_FACTS.filter((f) => ids.includes(f.conceptId)) });
  const call = await lageIO.quick.compose(ctxOf(), taskOf("qa:lage", "author_quick", input));
  check("…the quick composer lists the same names as MEMBERS (the author's KEY_ALT translates them one by one)",
    /SET: S1\nTITLE: Lagemaße\nORDERED: no\nCOUNT: 3\nMEMBERS: Median ; Modus ; Mittelwert\n/.test(texts(call)[1]), texts(call)[1]);
}

// §3 booking
function booking() {
  console.log("P9c: where a member's items book");
  const pool = [...FACTS, L_MD, L_MO, L_MW];
  check("a bare list element of a set he recalls by name books on the set row: a sequence member, a member named by its VALUE, an example",
    eq(bookingOf(NOM, pool), { kind: "set", id: "S-sk" }) && eq(bookingOf(L_MO, pool), { kind: "set", id: "S-lage" }) && eq(bookingOf(B_NOM, pool), { kind: "set", id: "S-built" }));
  check("…a member with a claim of its own keeps its row („Ordinalskala: Rangordnung ohne gleiche Abstände“, a property)",
    eq(bookingOf(B_ORD, pool), { kind: "fact", id: "F-b-ord" }));
  check("…a member of a set of claims (no askable member), of a set left with one askable member, and a fact without a set keep their own row",
    eq(bookingOf(A_NORM, pool), { kind: "fact", id: A_NORM.id }) && eq(bookingOf(A_IND, pool), { kind: "fact", id: A_IND.id })
    && eq(bookingOf(L_MD, [L_MD, { ...L_MO, teachable: false }, { ...L_MW, status: "dropped", teachable: false }]), { kind: "fact", id: "F-l-md" })
    && eq(bookingOf(SD, pool), { kind: "fact", id: "F-sd" }));
  check("…the pool decides only through the member's own set: facts of other sets never count", eq(bookingOf(L_MD, [L_MD, NOM, ORD]), { kind: "fact", id: "F-l-md" }));

  const input: QuickTaskInput = { lectureId: "L1", factIds: ["F-nom", "F-b-ord", "F-sd"], setIds: [], studyIds: [], coreIds: [] };
  const q = quickDrafts({ cues: [
    cue("F1", "reverse", "Welches Skalenniveau ordnet Kategorien ohne Rangordnung?"),
    cue("F2", "reverse", "Was kennzeichnet die Ordinalskala gegenüber der Intervallskala?"),
    cue("F3", "reverse", "Welches Streuungsmaß ist die Quadratwurzel der Varianz?"),
  ] }, input, { F1: "F-nom", F2: "F-b-ord", F3: "F-sd" }, draftCtx());
  const target = (ref: string) => q.drafts.find((d) => d.ref === ref)?.draft.targets;
  check("a weak member's reverse cue targets its set as primary, the member in facts; a claim member's and a plain fact's their own row",
    eq(target("F-nom"), { facts: ["F-nom"], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "set", id: "S-sk" } })
    && eq(target("F-b-ord")?.primary, { kind: "fact", id: "F-b-ord" }) && eq(target("F-sd")?.primary, { kind: "fact", id: "F-sd" }), q.drafts.map((d) => [d.ref, d.draft.targets]));

  const scope: ClosedTarget[] = [
    { key: "C1", input: { factId: "F-nom", format: "statement", candidateIds: [], basisAllowed: { true: true, candidateIds: [] } }, fact: NOM, candidates: [] },
    { key: "C2", input: { factId: "F-var", format: "statement", candidateIds: [], basisAllowed: { true: true, candidateIds: [] } }, fact: VAR, candidates: [] },
  ];
  const statement = (key: string, text: string): ClosedReply["items"][number] => ({ key, format: "statement", stem: "", answer: "", distractors: [], basis: "TRUE", statement: text, correction: "" });
  const cd = closedDrafts({ items: [statement("C1", "Die Nominalskala ordnet Kategorien ohne Rangordnung."), statement("C2", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.")] },
    scope, { C1: "F-nom", C2: "F-var" }, draftCtx({ taskId: "T-c" }));
  const closed = (ref: string) => cd.drafts.find((d) => d.ref === ref)?.draft.targets;
  check("a closed item of a member without a row books on its set too; a plain fact's on its own row",
    eq(closed("F-nom")?.primary, { kind: "set", id: "S-sk" }) && eq(closed("F-nom")?.facts, ["F-nom"]) && eq(closed("F-var")?.primary, { kind: "fact", id: "F-var" }),
    cd.drafts.map((d) => [d.ref, d.draft.targets]));
}

// §4 the blind solver
function solver() {
  console.log("P9c: the blind solver asks every member");
  const labels = ["Objektivität", "Reliabilität", "Validität", "Normierung", "Ökonomie"];
  const secret: ItemSecret = { family: "set_recall", ordered: false, members: labels.map((label, i) => ({ label, accept: [{ form: label, origin: "key" }], position: i + 1, factId: `F-gk-${i}` })) };
  const item = stored("I-gk", "set_recall", secret, { text: "Nenne die fünf Gütekriterien.", conceptId: "C-gk" });
  const res = (answer: string): CheckResult => ({ key: "Q1", fits: [], why: "", answer, verdict: null, uses: [], operation: null,
    leak: { yes: false, note: "" }, compound: { yes: false, note: "" }, offContext: { yes: false, note: "" }, ambiguous: { yes: false, note: "" }, options: {} });
  const four = labels.filter((l) => l !== "Normierung").join(", ");
  const v = judgeSolve(res(four), item, {}, new Map());
  check("a solver answer missing one of 5 unordered members rejects the draft („answer: not the list“) — his own answer with that miss is correct",
    !v.ok && v.reason === "answer: not the list" && gradeSet(four, secret).verdict === "correct");
  check("…every member solves it", judgeSolve(res(labels.join(", ")), item, {}, new Map()).ok);
}

async function main() {
  names();
  await listDraft();
  booking();
  solver();
  finish("test-team-items-p9c.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
