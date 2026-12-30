// @suite teamitemsio
// Team engine — the live Hämatologie re-run's item findings, part 2 (P9d Should 1, 5, 6, 10, Could 3: loop, cores, trivia, labels), pure.
// Sixth file of `npm run test:teamitemsio`; part 1: tests/test-team-items-p9d.ts; one re-author per lecture through the DAG: tests/test-team-upload.ts.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — live P9b re-run“ and its P9d decisions):
 *   §1 the rejection loop: never a re-author for a key-bound reason, one round only, once per lecture (its quick chunks'
 *      families together, a later chunk alone); no `:r1` when the only miss is a form code did not ask (Should 1: redos
 *      took 69 % of the run's item tokens).
 *   §2 every core cue names what it asks, its elements capped to that; a Theory Kern never asks its onset (Should 6).
 *   §3 trivia: an acronym spelled out, a count of kinds; raw key labels cleaned (Should 10).
 *   §4 labels keep an ordinal their name needs, parentheses balanced (Could 3), a name the slide cut at a colon before its
 *      noun joined again (Should 5: the run's R60 and R70 list retired on such a cut label); a generic head inside a
 *      compound asserts no negated word (the run's R44).
 * Test content: statistics and psychology (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 rejection loop · §2 core cues · §3 trivia · §4 labels

import type { QuickReply } from "../src/lib/quiz/team-items-parse";
import { reaskTask } from "../src/lib/quiz/team-items-parse";
import type { ItemSecret } from "../src/lib/concepts/concept-item-types";
import type { CheckFact } from "../src/lib/concepts/concept-item-checks";
import { cueContradictions } from "../src/lib/concepts/concept-item-checks";
import { acronymSpelled, asksCount, cleanKeyLabel, countKeyOf } from "../src/lib/concepts/concept-item-cues";
import { coreAsksOf } from "../src/lib/concepts/concept-item-core-cues";
import { memberLabelOf } from "../src/lib/concepts/concept-item-terms";
import { balancedParens } from "../src/lib/concepts/concept-item-words";
import type { QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { quickDrafts } from "../src/lib/team/team-item-drafts";
import {
  authorFamilyOf, isRedoFamily, loopFamilies, planRejections, redoFixes, rejectedOf, unplanned, waveOrigin,
} from "../src/lib/team/team-item-acceptance";
import {
  byConcept, check, checkFact, concept, ctxWith, cue, draftCtx, eq, fact, finish, quickInput, reasonsOf, targetsOf, taskOf,
} from "./team-items-fixtures";

// §1 rejection loop (Should 1)
function rejectionLoop() {
  console.log("P9d — the rejection loop: key-bound reasons, one round, once per lecture");
  check("`redoFixes`: a homonym, a key that is no term, an element code built and a key missing from the candidates are no author's to fix",
    !redoFixes("homonym: Varianz") && !redoFixes("answer_in_cue: vertei…; key_not_term: „einige Werte“: not a term") && !redoFixes("element_meaning: E2: 1 content word")
    && !redoFixes("fits: the key is not among the candidates") && redoFixes("answer_in_cue: vertei…; ambiguous: auch F2") && redoFixes("fits: also Varianz"));
  check("`authorFamilyOf`: a check, its re-ask and pro re-run, the author's `:r1` and `:pro` are one family; a redo is a family of its own (`isRedoFamily`)",
    authorFamilyOf("chk:qa:F-a-F-b:solve:0") === "qa:F-a-F-b" && authorFamilyOf("chk:qa:F-a-F-b:r1:candidates:0:r1") === "qa:F-a-F-b"
    && authorFamilyOf("qa:F-a-F-b:pro:r1") === "qa:F-a-F-b" && authorFamilyOf("chk:cl:K-1:options:world:0:pro") === "cl:K-1" && authorFamilyOf("qa:redo:qa:F-a-F-b") === "qa:redo:qa:F-a-F-b"
    && isRedoFamily("qa:redo:qa:F-a-F-b") && isRedoFamily("cl:redo:cl:K-1") && !isRedoFamily("qa:F-a-F-b"));
  const of = (id: string, ref: string, form: string, reason: string) => rejectedOf({ id, dedupeKey: `q:${form}:${ref}:T-q`, text: "…", lectureId: "L1", authorTaskId: "T-q",
    targets: targetsOf({ facts: [ref] }) }, reason);
  const hom = of("I-1", "F-var", "reverse", "homonym: Varianz"), leak = of("I-2", "F-md", "forward", "answer_in_cue: robust"), ktn = of("I-3", "F-sd", "reverse", "key_not_term: „x“: not a term");
  if (!hom || !leak || !ktn) return check("rejectedOf read the fixtures", false);
  const origin = { key: "qa:F-a-F-b", priorityClass: 1, priority: 80 };
  const plan = planRejections([{ ...hom, count: 1 }, { ...leak, count: 1 }, { ...ktn, count: 1 }], origin, new Map());
  const redo = plan.followUps[0]?.input as unknown as QuickTaskInput | undefined;
  check("a first homonym or key_not_term marks the form unsuitable at once; the leak gets the family's one re-author `qa:redo:<author>`",
    eq(plan.unsuitable, [{ factId: "F-var", form: "reverse" }, { factId: "F-sd", form: "reverse" }]) && plan.followUps.length === 1
    && plan.followUps[0].key === "qa:redo:qa:F-a-F-b" && eq(redo?.factIds, ["F-md"]) && eq(redo?.redo?.map((r) => r.reason), ["answer_in_cue: robust"]), plan);
  const round = planRejections([{ ...leak, count: 1 }], { ...origin, key: "qa:redo:qa:F-a-F-b" }, new Map());
  check("…the redo round's rejections mark the form unsuitable, never a second re-author", !round.followUps.length && eq(round.unsuitable, [{ factId: "F-md", form: "forward" }]));
  const quick = [{ key: "qa:F-a-F-b", lectureId: "L1" }, { key: "qa:F-c-F-d", lectureId: "L1" }, { key: "qa:F-a-F-b:r1", lectureId: "L1" }, { key: "qa:F-e-F-f", lectureId: "L2" },
    { key: "qa:redo:qa:F-a-F-b", lectureId: "L1" }];
  check("`loopFamilies`: a lecture's first quick chunks loop together (never another lecture's, never its redo round); a closed or redo family alone",
    eq([...loopFamilies("qa:F-c-F-d", quick)].sort(), ["qa:F-a-F-b", "qa:F-c-F-d"]) && eq([...loopFamilies("qa:F-e-F-f", quick)], ["qa:F-e-F-f"])
    && eq([...loopFamilies("qa:redo:qa:F-a-F-b", quick)], ["qa:redo:qa:F-a-F-b"]) && eq([...loopFamilies("cl:K-1", quick)], ["cl:K-1"]));
  const later = of("I-4", "F-cv", "forward", "answer_in_cue: stichpr");
  check("`unplanned`: a quick draft a re-author of the run already carries is not planned again (a chunk the settle adds later loops on its own)",
    !!later && eq(unplanned([leak, ...(later ? [later] : [])], [{ ref: "F-md", form: "forward" }]).map((r) => r.itemId), ["I-4"])
    && eq(unplanned([leak], [{ ref: "F-md", form: "reverse" }]).map((r) => r.itemId), ["I-2"]));
  // Review P9D-COR-4: a closed re-author carries its drafts too; a later wave of the same families gets a key of its own.
  const closedLeak = rejectedOf({ id: "I-5", dedupeKey: "c:mc:F-md:T-c", text: "…", lectureId: "L1", authorTaskId: "T-c", targets: targetsOf({ facts: ["F-md"] }) }, "answer_in_cue: robust");
  check("`unplanned` reads the role: a closed draft a `cl:redo` carries is not planned again, a quick redo of the same ref and form carries no closed draft",
    !!closedLeak && !unplanned([closedLeak], [{ ref: "F-md", form: "mc", role: "author_closed" }]).length && unplanned([closedLeak], [{ ref: "F-md", form: "mc" }]).length === 1);
  const taken = new Set(["qa:redo:qa:F-a-F-b", "qa:redo:qa:F-a-F-b:w2", "cl:redo:cl:K-1"]);
  check("`waveOrigin`: the first family while its redo key is free, else the first free `:w<n>` (n ≥ 2), for quick and closed families alike",
    waveOrigin("qa:F-c-F-d", taken) === "qa:F-c-F-d" && waveOrigin("qa:F-a-F-b", taken) === "qa:F-a-F-b:w3" && waveOrigin("cl:K-1", taken) === "cl:K-1:w2"
    && isRedoFamily(`qa:redo:${waveOrigin("qa:F-a-F-b", taken)}`) && authorFamilyOf(`chk:qa:redo:${waveOrigin("qa:F-a-F-b", taken)}:solve:0`) === "qa:redo:qa:F-a-F-b:w3");
  const reply: QuickReply = { cues: [cue("F1", "reverse", "Welches Streuungsmaß ist die Quadratwurzel der Varianz?"), cue("F2", "forward", "Cronbachs Alpha – welcher Wert? Ein Satz.")] };
  const keyMap = { L1: "L1", F1: "F-sd", F2: "F-alpha" };
  const built = quickDrafts(reply, quickInput({ factIds: ["F-sd", "F-alpha"] }), keyMap, draftCtx());
  check("a key written only in a form code did not ask counts as answered: no `:r1` (the run's 43.8k-token re-ask for no draft)",
    built.drafts.length === 1 && eq([...built.answered].sort(), ["F1", "F2"]) && reaskTask(taskOf("qa:F-sd-F-alpha", "author_quick", quickInput({})), keyMap, built.answered) === null,
    { answered: [...built.answered], warnings: built.warnings });
}

// §2 core cues (Should 6)
const ktt = (id: string, subject: string, relation: string, value: string) => fact(id, { conceptId: "C-ktt", type: "property", facet: "claim", subject, relation, value, page: 15 });
const KTT = [ktt("F-k1", "Messwert", "=", "wahrer Wert plus Messfehler"), ktt("F-k2", "Messfehler", "sind", "unsystematisch und unkorreliert"), ktt("F-k3", "Reliabilität", "steigt", "über mehrere Wochen Übung")];
function coreCues() {
  console.log("P9d — every core cue names its asks");
  const c = ctxWith(KTT, {}, [], [...byConcept.values(), concept("C-ktt", "Klassische Testtheorie", { kind: "Theory", kern: true })]);
  // [P9h] (f): a lone claim asks its SUBJECT when that names something other than the unit (tests/test-team-items-p9h.ts §1).
  check("a one-facet core's ASKS: one per fact (its SUBJECT), a Theory Kern's timing left out; [P9h] a lone claim asks by its SUBJECT too",
    coreAsksOf("Theory", KTT, "Klassische Testtheorie", "german") === "Messwert ; Messfehler" && coreAsksOf("Theory", [KTT[0]], "Klassische Testtheorie", "german") === "Messwert"
    && coreAsksOf("Theory", [KTT[2]], "Klassische Testtheorie", "german") === null, coreAsksOf("Theory", KTT, "Klassische Testtheorie", "german"));
  const draft = (text: string) => quickDrafts({ cues: [cue("U1", "core", text)] }, quickInput({ coreIds: ["C-ktt"] }), { L1: "L1", U1: "C-ktt" }, c).drafts[0];
  const named = draft("Klassische Testtheorie: was gilt für Messwert und Messfehler? Zwei Sätze."), open = draft("Was besagt die Klassische Testtheorie im Kern? Zwei bis drei Sätze.");
  const one = draft("Klassische Testtheorie: was gilt für den Messwert? Ein Satz.");
  const ids = (d: typeof named) => (d?.draft.secret.family === "forward_cue" ? d.draft.secret.elements.map((e) => e.factIds[0]) : []);
  check("the cue naming both asks keeps both facts as core elements (never the timing fact) and passes",
    eq(ids(named), ["F-k1", "F-k2"]) && !named?.reasons.length, named?.reasons);
  check("…one ask named: one element; an open „im Kern“ over several facts names none (`element_core`, the run's ambiguous AB0 core)",
    eq(ids(one), ["F-k1"]) && !one?.reasons.length && (open?.reasons ?? []).some((r) => r.startsWith("element_core: the core cue names none of Messwert ; Messfehler")), [one?.reasons, open?.reasons]);
}

// §3 trivia (Should 10)
function trivia() {
  console.log("P9d — trivia cues and raw key labels");
  check("an acronym key spelled out by the cue's initials (stop words skipped); never by chance, never a two-letter key",
    acronymSpelled("Welches Modell heißt General Linear Model?", "GLM") === "General Linear Model" && acronymSpelled("Wie heißt der Standard Error of the Mean?", "SEM") === "Standard Error of the Mean"
    && acronymSpelled("Welches Modell verallgemeinert die Regression?", "GLM") === null && acronymSpelled("Welche Streuung der Daten?", "SD") === null);
  check("a count of kinds (a number up to 20 or a spelled-out one, alone or before a noun), never a measure; a cue that asks how many",
    eq(countKeyOf("2 Fehlerarten"), { count: 2, rest: "Fehlerarten" }) && eq(countKeyOf("vier Skalenniveaus"), { count: 4, rest: "Skalenniveaus" }) && eq(countKeyOf("4"), { count: 4, rest: "" })
    && countKeyOf("120 Tage") === null && countKeyOf("15 %") === null && countKeyOf("5 l") === null && countKeyOf("Varianz") === null
    && asksCount("Wie viele Skalenniveaus gibt es?") && !asksCount("Welche Skalenniveaus gibt es?"));
  check("`cleanKeyLabel`: field signs and a parenthesised list off (the list's parts its forms), a count dropped, parentheses balanced",
    eq(cleanKeyLabel("negativ: (r < 0, fallend)"), { label: "negativ", forms: ["r < 0", "fallend"] }) && eq(cleanKeyLabel("4 Skalenniveaus"), { label: "Skalenniveaus", forms: [] })
    && cleanKeyLabel("Mangel an Varianz (häufigste Ursache").label === "Mangel an Varianz (häufigste Ursache)" && cleanKeyLabel("120 Tage").label === "120 Tage");
  const ERR = fact("F-err", { conceptId: "C-test", type: "classification", facet: "definition", subject: "2 Fehlerarten", relation: ":", value: "Fehler 1. Art und Fehler 2. Art", page: 6 });
  const DIR = fact("F-dir", { conceptId: "C-cov", type: "direction", facet: "properties", subject: "Ein Zusammenhang mit fallendem Y bei steigendem X", relation: "ist", value: "negativ: (r < 0)", keySlot: "value", page: 4 });
  const GLM = fact("F-glm", { conceptId: "C-test", type: "definition", facet: "definition", subject: "GLM", relation: "verallgemeinert", value: "die lineare Regression auf viele Prädiktoren", page: 6 });
  const c = ctxWith([ERR, DIR, GLM]);
  const count = reasonsOf(c, "F1", "F-err", cue("F1", "reverse", "Wie viele Arten von Entscheidungsfehlern unterscheidet der Signifikanztest?")) ?? [];
  const glm = reasonsOf(c, "F1", "F-glm", cue("F1", "reverse", "Welches Modell heißt General Linear Model?")) ?? [];
  check("a reverse cue asking how many of a count key's kinds is trivia (`key_not_term`: key-bound, no re-author); one spelling out its acronym leaks it",
    count.some((r) => r === "key_not_term: „2 Fehlerarten“: a count of kinds — trivia") && glm.some((r) => r === "answer_in_cue: „General Linear Model“ spells out „GLM“"), [count, glm]);
  const dir = quickDrafts({ cues: [cue("F1", "reverse", "Welche Richtung hat ein Zusammenhang, wenn Y bei steigendem X fällt?")] }, quickInput({ factIds: ["F-dir"] }), { L1: "L1", F1: "F-dir" }, c).drafts[0];
  const key = (dir?.draft.secret as ItemSecret | undefined)?.family === "reverse_cue" ? (dir?.draft.secret as Extract<ItemSecret, { family: "reverse_cue" }>).key : null;
  check("…the reverse key reads its cleaned label („negativ“), the printed signs a form of it", key?.label === "negativ" && !!key.accept.some((a) => a.form === "r < 0"), key);
}

// §4 labels
function labels() {
  console.log("P9d — labels and a generic head inside a compound");
  const m = (subject: string, keySlot = "value") => memberLabelOf({ type: "example", keySlot, subject, value: keySlot === "value" ? "" : "robust" });
  check("a printed position stays when the rest is no name („1. Messung ohne Intervention“ is the first measurement), goes before a name; parentheses balanced",
    m("1. Messung ohne Intervention") === "1. Messung ohne Intervention" && m("1. Nullmessung") === "Nullmessung" && m("Median (robust", "subject") === "Median (robust)"
    && balancedParens("Modus) (häufigster Wert") === "Modus (häufigster Wert)" && balancedParens("Median (") === "Median", [m("1. Messung ohne Intervention"), m("Median (robust", "subject")]);
  const cut = (subject: string, value: string, relation = ":") => memberLabelOf({ type: "sequence", keySlot: "subject", subject, value, relation });
  check("a name the slide cut at a colon before its noun is joined again (live-run Should 5); never a feature, a noun SUBJECT or a verb RELATION",
    cut("verzerrte zweiseitig", "Verteilung") === "verzerrte zweiseitig Verteilung" && cut("verzerrte zweiseitig", "Verteilung (schief)") === "verzerrte zweiseitig Verteilung"
    && cut("nominal", "Kategorien ohne Ordnung") === "nominal" && cut("Nullhypothese", "Annahme") === "Nullhypothese" && cut("verzerrte", "Verteilung", "erzeugt") === "verzerrte"
    && memberLabelOf({ type: "sequence", keySlot: "subject", subject: "verzerrte", value: "Verteilung" }) === "verzerrte",
    [cut("verzerrte zweiseitig", "Verteilung"), cut("nominal", "Kategorien ohne Ordnung")]);
  const HAB: CheckFact = { ...checkFact("Habituation", ":", "wiederholter Reiz ohne Reaktion"), id: "F-hab", keySlot: "subject" };
  check("a generic head of a negated scope („ohne Reaktion“) is asserted only as a word of its own, never inside „Orientierungsreaktion“ (the run's R44)",
    !cueContradictions("Wie heißt die Lernform, bei der die Orientierungsreaktion auf einen wiederholten Reiz ausbleibt?", [HAB]).length
    && eq(cueContradictions("Wie heißt es, wenn ein wiederholter Reiz eine Reaktion auslöst?", [HAB]).map((i) => i.detail), ["F-hab: negation dropped"]));
}

async function main() {
  rejectionLoop();
  coreCues();
  trivia();
  labels();
  finish("test-team-items-p9d-rules.ts");
}
main().catch((e) => { console.error(e); process.exit(1); });
