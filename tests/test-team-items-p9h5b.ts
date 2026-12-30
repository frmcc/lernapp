// @suite teamitemsio
// Team engine — the fix round after runs 9–11 (P9h5 part B, slot S3): bracketed keys, the reverse redo, check 8's SUBJECT, names cue, ordered recalls; pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Orchestrator decisions on the eleventh run and the cross-lecture picture
 * (2026-10-04) → P9h5 part B“: X9, X11 and SYS10-8; „Real-run findings — eleventh live run …“, „… tenth live run …“). Every fix must
 * hold on any lecture, so the pins are statistics shapes and Statistik I's own lines (Schäfer, lecture 1, p23 the Forschungsprozess).
 *   §1 X9 `concept-item-keys.ts › printedNoun`: one bracket or quote pair right around the key is its word boundary (run 11's p15
 *      „… Bereitstellung (Sympathikusaktivierung)“ retired R2/R3 key_not_term) — never a bracket holding more, a > 2-word phrase,
 *      English, a line's start, a mismatched pair.
 *   §2 X9 `team-items-io.ts › rejectedLines`: a `from` "reverse" line reads „- reverse: - — <reason>“ (run 11's R16 kept R13's dead
 *      frame); a plain redo line keeps its text.
 *   §3 X9 `concept-item-checks.ts › copiedRun`'s `own` and `concept-item-drafts.ts › checkCueDraft`: a run inside the card fact's own
 *      SUBJECT is no copy (R22/R23 died „paraphrase“ naming p15's SUBJECTs); another copied run, and a study brief, still fail.
 *   §4 X11 `concept-head-names.ts › pluralTitle`, `team-item-drafts.ts › namesCueText`: plain only for a counted title or a head with
 *      an unambiguous plural ending (the closed list); „-e“/„-en“ heads that can be singular, an adjective + noun, a sentence and a
 *      singular-shaped noun are quoted; English keeps its „-s“ test.
 *   §5 X11 `concept-item-cues.ts › answerLeaks`: a frame word naming a member label's word is not exempt (run 10's „Unabhängige und
 *      abhängige Variable“); a derivation and another title word stay exempt. [P9h5 review] COR-2 the members' shared class noun is
 *      exempt; FID-8 `concept-head-names.ts › titleNamesMember` needs the member's label in the title; COR-5 `team-item-set-draft.ts ›
 *      listTitleOf` drops „die/the“ with the count; GEN-B3 `concept-twin-names.ts › twinUnitsOf`: near-equal lists, one deck, related names.
 *   §6 SYS10-8 `concept-set-recall.ts › setRecall`: members sharing a POS are one recall member; a position gap keeps the longest run
 *      (≥ 2, else none), complete false, with the warning; anything else recalls as before. [integrator] `› hasRecall`: the item planner's test
 *      (`team-code-roles.ts › quickFollowUps`) — an ordered list without two consecutive positions is never planned.
 *   §7 SYS10-8 `team-item-drafts.ts › setDraft` (through `team-item-set-draft.ts › listParts`) and `team-items-io.ts › composeQuick`'s
 *      SET block agree: one secret member accepting both alternatives, a limited recall's members and COUNT „-“, the cue check holding
 *      every member's label; no SET block and no draft without a run of two.
 * Test content: statistics (root rule 12). No model, no database.
 */
// SECTIONS (grep "^// §"):
//   §1 bracketed keys · §2 the reverse redo · §3 check 8's SUBJECT · §4 the names cue's German · §5 title leaks · §6 the recall · §7 draft and SET block

import type { ItemFact, ItemReads, ItemSet } from "../src/lib/quiz/team-items-reads";
import { IMAGE_TEXT_MARK } from "../src/lib/concepts/concept-anchor";
import { printedNoun } from "../src/lib/concepts/concept-item-keys";
import { copiedRun } from "../src/lib/concepts/concept-item-checks";
import { checkCueDraft } from "../src/lib/concepts/concept-item-drafts";
import { answerLeaks } from "../src/lib/concepts/concept-item-cues";
import { pluralTitle, titleNamesMember } from "../src/lib/concepts/concept-head-names";
import { plainNameKey, twinUnitsFrom, twinUnitsOf } from "../src/lib/concepts/concept-twin-names";
import { listTitleOf } from "../src/lib/team/team-item-set-draft";
import { hasRecall, setRecall } from "../src/lib/concepts/concept-set-recall";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import { namesCueDraft, namesCueText, quickDrafts } from "../src/lib/team/team-item-drafts";
import { check, checkFact, concept, ctxOf, ctxWith, cue, eq, fact, finish, quickInput, reads, SD, taskOf, texts } from "./team-items-fixtures";

// §1 bracketed keys

console.log("§1 bracketed term keys (X9)");
check("a key in brackets or quotes right around it, after a word of its line, is printed: „Streuung (Standardabweichung)“, „Abweichung „Varianz““",
  printedNoun("Standardabweichung", { anchor: "Streuung der Werte (Standardabweichung)" }) && printedNoun("Varianz", { anchor: "die mittlere quadrierte Abweichung „Varianz“ genannt" })
  && printedNoun("Standardabweichung", { anchor: "Streuung [Standardabweichung]" }));
check("…alone on a transcript's line and coordinated in quotes too („„Mittelwert“ und „Median““)",
  printedNoun("Standardabweichung", { anchor: "x", pages: [`Folie\n${IMAGE_TEXT_MARK}\n(Standardabweichung)`] }) && printedNoun("Mittelwert", { anchor: "Lagemaße: „Mittelwert“ und „Median“" }));
check("…never a bracket holding more than the key, a phrase of > 2 words, English, a line's start without a word before, a mismatched pair",
  !printedNoun("Standardabweichung", { anchor: "Streuung (Standardabweichung der Stichprobe)" }) && !printedNoun("siehe Abbildung oben", { anchor: "Streuung (siehe Abbildung oben)" })
  && !printedNoun("Standardabweichung", { anchor: "Streuung (Standardabweichung)" }, "english") && !printedNoun("Standardabweichung", { anchor: "(Standardabweichung) der Werte" })
  && !printedNoun("Standardabweichung", { anchor: "Streuung (Standardabweichung]" }) && !printedNoun("Mittelwert", { anchor: "Lagemaße: „Mittelwert“ und „median“" }));

// §2 the reverse redo

async function reverseRedo(): Promise<void> {
  console.log("§2 the from:reverse redo (X9)");
  const dead = { ...SD, unsuitable: ["reverse"] };
  const r2: ItemReads = { ...reads, facts: async (_u, ids) => (ids.includes("F-sd") ? [dead] : []) };
  const DEAD_CUE = "Welches Streuungsmaß berechnet man als Wurzel aus der mittleren quadrierten Abweichung?";
  const composed = await itemsIO(r2).quick.compose(ctxOf(), taskOf("qa:redo:qa:sd", "author_quick", quickInput({ factIds: ["F-sd"], redo: [{ ref: "F-sd", form: "forward", from: "reverse",
    text: DEAD_CUE, reason: "key_not_term: „Wurzel aus der Varianz“: not a term" }] })));
  const text = texts(composed).join("\n");
  check("a forward redo of a dead reverse card shows „- reverse: - — <reason>“: the reason, never the dead cue's words",
    text.includes("FORMS: forward") && text.includes("REJECTED: - reverse: - — key_not_term: „Wurzel aus der Varianz“: not a term") && !text.includes(DEAD_CUE) && !text.includes("mittleren quadrierten"), text.slice(0, 900));
  const plain = await itemsIO(reads).quick.compose(ctxOf(), taskOf("qa:redo:qa:sd2", "author_quick", quickInput({ factIds: ["F-sd"], redo: [{ ref: "F-sd", form: "forward",
    text: "Standardabweichung – was ist sie? Ein Satz.", reason: "element_core: x" }] })));
  check("…a redo of a dead forward card keeps its own text („- forward: <text> — <reason>“)",
    texts(plain).join("\n").includes("REJECTED: - forward: Standardabweichung – was ist sie? Ein Satz. — element_core: x"));
}

// §3 check 8's SUBJECT

console.log("§3 check 8 and the card's own SUBJECT (X9)");
const SUBJ = "Mittelwert der Stichprobe vom Umfang n";
const MEAN_ANCHOR = `${SUBJ}: Summe der Werte geteilt durch n`;
check("a copied 5-word run lying inside the card fact's own SUBJECT is no paraphrase",
  !copiedRun(`${SUBJ} – wie wird er berechnet?`, [MEAN_ANCHOR], undefined, [SUBJ]).length);
check("…without the SUBJECT, or for another copied run of the anchor, check 8 still fails",
  copiedRun(`${SUBJ} – wie wird er berechnet?`, [MEAN_ANCHOR])[0]?.code === "paraphrase"
  && copiedRun("Mittelwert – ist das die Summe der Werte geteilt durch n?", [MEAN_ANCHOR], undefined, [SUBJ])[0]?.detail === "summe der werte geteilt durch");
{
  const mean = { ...checkFact(SUBJ, ":", "Summe der Werte geteilt durch n"), anchor: MEAN_ANCHOR };
  const run = (form: "forward" | "reverse" | "core" | "study_brief") => checkCueDraft({ form, text: `${SUBJ} – wie wird er berechnet?`, facts: [mean], pages: [MEAN_ANCHOR], names: new Set(),
    elements: [{ id: "E1", text: mean.value, factIds: ["F-x"], core: true, kind: "fact" }] }).map((i) => i.code);
  check("`checkCueDraft`: forward, reverse and core cues may name their facts' SUBJECT; a study brief keeps the plain check",
    !run("forward").includes("paraphrase") && !run("reverse").includes("paraphrase") && !run("core").includes("paraphrase") && run("study_brief").includes("paraphrase"),
    { forward: run("forward"), reverse: run("reverse"), core: run("core"), study_brief: run("study_brief") });
}

// §4 the names cue's German

console.log("§4 the names cue's German (X11)");
check("plain for a head with an unambiguous plural ending („Skalenniveaus“, „Kennwerte“, „Items“) and the plain title drops its plural article",
  namesCueText("Skalenniveaus", 4, true, "german") === "Nenne die vier Skalenniveaus in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("Kennwerte", 3, false, "german") === "Nenne die drei Kennwerte mit ihren Namen." && namesCueText("Items", 14, false, "german") === "Nenne die 14 Items mit ihren Namen."
  && namesCueText("Die Mittelwerte", 3, false, "german") === "Nenne die drei Mittelwerte mit ihren Namen.");
check("…quoted for a head in „-e“/„-en“ that can be singular, a singular-shaped noun, an adjective + noun and a title with an author and year",
  namesCueText("Hypothese", 2, false, "german") === "Nenne die zwei Elemente von „Hypothese“ mit ihren Namen."
  && namesCueText("Methode", 3, true, "german") === "Nenne die drei Schritte von „Methode“ in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("Forschungsprozess", null, true, "german") === "Nenne die Schritte von „Forschungsprozess“ in der richtigen Reihenfolge mit ihren Namen."
  && namesCueText("deskriptive Kennwerte", 3, false, "german") === "Nenne die drei Elemente von „deskriptive Kennwerte“ mit ihren Namen."
  && namesCueText("Testtheorie nach Lord und Novick, 1968", 2, false, "german") === "Nenne die zwei Elemente von „Testtheorie nach Lord und Novick, 1968“ mit ihren Namen.");
check("…English keeps its plural „s“: „levels of measurement“ plain, „The research process“ quoted",
  namesCueText("levels of measurement", 4, true, "english") === "Name the four levels of measurement in the right order by their names."
  && namesCueText("The research process", 3, true, "english") === "Name the three steps of “The research process” in the right order by their names.");
check("`pluralTitle`: a counted title is plural — unless an adjective or a sentence makes it a title to quote; „-arten“ alone is no plural („Kindergarten“)",
  pluralTitle("Arten von Skalen", "german", true) && !pluralTitle("Arten von Skalen", "german") && !pluralTitle("deskriptive Kennwerte", "german", true)
  && !pluralTitle("Zwei deskriptive Kennwerte", "german") && pluralTitle("Zwei Kennwerte der Streuung", "german"));
check("…a sentence after a plural head (a finite verb, a lower-case word that is no noun's adjective, a question, > 6 content words), a colon, a capitalised first adjective: quoted",
  !pluralTitle("Tests nach Fisher sind robust", "german") && !pluralTitle("Tests bei Ausreißern robust", "german") && !pluralTitle("Tests der Statistik?", "german")
  && !pluralTitle("Kennwerte der Verteilung von Messwerten aus Studien mit Stichproben unterschiedlicher Größe", "german") && !pluralTitle("Kennwerte beschreiben die Verteilung", "german")
  && !pluralTitle("Streuung: Kennwerte", "german") && !pluralTitle("Statistische Kennwerte", "german") && !pluralTitle("Zu den häufigsten Fehlern bei Tests in der Statistik zählen Ausreißer", "german"));
check("…an adjective in the complement is no sentence: „Tests bei kleinen Stichproben“, „Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)“ plural",
  pluralTitle("Tests bei kleinen Stichproben", "german") && pluralTitle("Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)", "german"));
check("…the closed list: „Signifikanztests“, „Interviews“, „Faktoren“, „Kategorien“, „Ausprägungen“ plural; „Konsens“, „Bias“, „Status“, „Prozess“, „Verhalten“ never",
  ["Signifikanztests", "Interviews", "Faktoren", "Kategorien", "Ausprägungen", "Möglichkeiten der Ausprägungen von Variablen"].every((t) => pluralTitle(t, "german"))
  && ["Konsens", "Bias", "Status", "Prozess", "Verhalten", "Verteilung der Werte"].every((t) => !pluralTitle(t, "german")));

// §5 title leaks

console.log("§5 a title word naming a member (X11)");
check("a frame word that IS a member label's word (inflected) leaks: run 10's „Unabhängige und abhängige Variable“ quoted in a cue",
  answerLeaks("Nenne die zwei Elemente von „Unabhängige und abhängige Variable“ mit ihren Namen.", ["unabhängig", "abhängig"], ["Unabhängige und abhängige Variable"]).length > 0
  && answerLeaks("Nenne die drei Elemente von „Varianz“ mit ihren Namen.", ["Varianzanalyse", "Kovarianz", "Standardabweichung"], ["Varianz"]).length > 0);
check("…a title word naming no member, or only a derivation of one („Statistik“ beside „statistische“), stays exempt",
  !answerLeaks("Nenne die zwei Möglichkeiten der Beobachtbarkeit von Variablen.", ["manifest", "latent"], ["Zwei Möglichkeiten der Beobachtbarkeit von Variablen"]).length
  && !answerLeaks("Nenne die zwei Elemente von „Statistik in der Psychologie“.", ["statistische Signifikanz", "praktische Bedeutsamkeit"], ["Statistik in der Psychologie"]).length
  && eq(answerLeaks("Welches Streuungsmaß ist die Wurzel aus der Varianz?", ["Standardabweichung"]), []));
// [P9h5 review] COR-2: the class noun every member holds is no member's name; FID-8: a member's distinguishing label must stand in the
// title; COR-5: an article before the count goes with it; GEN-B3: twin units need near-equal lists of one deck under related names.
check("[COR-2] „Nenne die zwei Stichproben mit ihren Namen.“, „Nenne die drei Messzeitpunkte …“ leak nothing (the shared class noun); run 10's title still leaks (§5 above)",
  eq(answerLeaks("Nenne die zwei Stichproben mit ihren Namen.", ["Stichprobe A", "Stichprobe B"], ["Zwei Stichproben", "Experiment"]), [])
  && eq(answerLeaks("Nenne die drei Messzeitpunkte der Studie.", ["Messzeitpunkt 1", "Messzeitpunkt 2", "Messzeitpunkt 3"], ["Drei Messzeitpunkte"]), []));
check("[FID-8] „Drei Messzeitpunkte“ names no member „Messzeitpunkt 1“ (its label is not in the title); „Messzeitpunkt 1 und 2“ does",
  !titleNamesMember("Drei Messzeitpunkte", "Messzeitpunkt 1") && !titleNamesMember("Zwei Stichproben", "Stichprobe A") && titleNamesMember("Messzeitpunkt 1 und 2", "Messzeitpunkt 1"));
const cueOf = (name: string, n: number) => { const t = listTitleOf(name); return namesCueText(t, n, false, "german", pluralTitle(t, "german", t !== name)); };
check("[COR-5] „Die drei Hauptgütekriterien“ → „Nenne die drei Hauptgütekriterien mit ihren Namen.“ (was „die drei drei“); „Die beiden Fehlerarten“ alike; „Die Mittelwerte“ as before",
  cueOf("Die drei Hauptgütekriterien", 3) === "Nenne die drei Hauptgütekriterien mit ihren Namen." && cueOf("Die beiden Fehlerarten", 2) === "Nenne die zwei Fehlerarten mit ihren Namen."
  && cueOf("Die Mittelwerte", 3) === "Nenne die drei Mittelwerte mit ihren Namen.", [cueOf("Die drei Hauptgütekriterien", 3), cueOf("Die beiden Fehlerarten", 2)]);
{
  const A = ["Normalverteilung", "Varianzhomogenität", "Intervallskalenniveau", "Unabhängige Beobachtungen"];
  const f = (unit: string, src: string, labels: string[]) => labels.map((subject, i) => ({ conceptId: unit, setId: `S-${unit}`, type: "criterion", keySlot: "subject", subject, relation: ":", value: "Voraussetzung", id: `${unit}-${i}`, sourceId: src }));
  const T = (id: string, label: string) => ({ id: `c:${id}`, ownerKind: "concept" as const, ownerId: id, label, forms: [], slotType: "term" as const });
  const twins = (a: string, b: string, srcB: string, lb = A) => { const us = twinUnitsFrom([T("a", a), T("b", b)], [...f("a", "D1", A), ...f("b", srcB, lb)]); return twinUnitsOf(us[0], us, plainNameKey); };
  check("[GEN-B3] „t-Test“ / „Varianzanalyse“ listing the same assumptions are no twins, in one deck or two; two names of one test are, in one deck only",
    !twins("t-Test", "Varianzanalyse", "D1").length && !twins("t-Test", "Varianzanalyse", "D2").length && eq(twins("t-Test für zwei Stichproben", "t-Test für unabhängige Stichproben", "D1"), ["b"])
    && !twins("t-Test für zwei Stichproben", "t-Test für unabhängige Stichproben", "D2").length);
  check("…nor lists sharing 3 of 4 labels (under 80 % of each)", !twins("t-Test für zwei Stichproben", "t-Test für unabhängige Stichproben", "D1", [...A.slice(0, 3), "Sphärizität"]).length);
}

// §6 the recall

console.log("§6 the recall of an ordered list (SYS10-8)");
const LIST = { name: "Der Forschungsprozess", ordered: true, status: "complete", size: 4 };
const at = (...pos: (number | null)[]) => pos.map((p) => ({ pos: p }));
check("members sharing a POS are ONE recall member (the first by member order; the other an alternative); complete when the positions fill the list",
  eq(setRecall(LIST, at(1, 2, 2, 3, 4)), { members: [{ at: 0, also: [], position: 1 }, { at: 1, also: [2], position: 2 }, { at: 3, also: [], position: 3 }, { at: 4, also: [], position: 4 }], complete: true, warning: null }));
check("positions 1–3, 5: the recall asks 1–3, never complete, and says so",
  eq(setRecall({ ...LIST, size: 5 }, at(1, 2, 3, 5)), { members: [{ at: 0, also: [], position: 1 }, { at: 1, also: [], position: 2 }, { at: 2, also: [], position: 3 }], complete: false,
    warning: "ordered set „Der Forschungsprozess“: positions 1–3, 5 — recall limited to 1–3" }));
check("…positions 1, 3: no recall; 1, 2, 4, 5: the earliest run of the longest",
  eq(setRecall(LIST, at(1, 3)), { members: [], complete: false, warning: "ordered set „Der Forschungsprozess“: positions 1, 3 — no recall (no 2 consecutive positions)" })
  && eq(setRecall({ ...LIST, size: 5 }, at(1, 2, 4, 5)).members.map((m) => m.position), [1, 2]));
check("…an unordered list, a member without a POS, distinct contiguous positions (a missing first or last one too): every member, as before",
  eq(setRecall({ ...LIST, ordered: false }, at(1, 1, 3)).members.map((m) => [m.at, m.position]), [[0, 1], [1, 1], [2, 3]])
  && eq(setRecall(LIST, at(1, null, 3)).members.map((m) => m.position), [1, 2, 3]) && eq(setRecall(LIST, at(2, 3, 4)), { members: [0, 1, 2].map((i) => ({ at: i, also: [], position: i + 2 })), complete: false, warning: null })
  && setRecall(LIST, at(1, 2, 3, 4)).complete);
const stepRow = (subject: string, setPos: number | null) => ({ type: "sequence", keySlot: "subject", subject, value: "-", setPos });
check("[integrator] `hasRecall`, the item planner's test (`team-code-roles.ts › quickFollowUps`): 2 members named as before, an ordered list only with 2 consecutive positions",
  hasRecall(false, [stepRow("Stichprobe ziehen", 1), stepRow("Daten erheben", 3)]) && hasRecall(true, [stepRow("Stichprobe ziehen", 1), stepRow("Daten erheben", 2), stepRow("Hypothesen prüfen", 4)])
  && hasRecall(true, [stepRow("Stichprobe ziehen", null), stepRow("Daten erheben", 3)])
  && !hasRecall(true, [stepRow("Stichprobe ziehen", 1), stepRow("Daten erheben", 3)]) && !hasRecall(true, [stepRow("Stichprobe ziehen", 2), stepRow("Daten erheben", 2)])
  && !hasRecall(false, [stepRow("Stichprobe ziehen", 1), stepRow("Stichprobe ziehen", 2)]));

// §7 draft and SET block

const step = (id: string, pos: number, label: string, o: Partial<ItemFact> = {}) => fact(id, { conceptId: "C-fp", type: "sequence", facet: "logic", setId: "S-fp", pos, subject: label, relation: "",
  value: "", page: 23, accept: [{ form: label, origin: "key" }], anchor: label, ...o });
const FORK = [step("F-w", 1, "Wundern, Raten, Fragen"), step("F-h", 2, "Forschungshypothese"), step("F-q", 2, "Forschungsfrage"), step("F-o", 3, "Operationalisierung"), step("F-d", 4, "Daten")];
const GAP = [step("F-w", 1, "Wundern, Raten, Fragen"), step("F-t", 2, "Theorie"), step("F-o", 3, "Operationalisierung"), step("F-a", 4, "Datenanalyse", { teachable: false }), step("F-i", 5, "Interpretation")];
const listOf = (members: ItemFact[], size: number): ItemSet => ({ id: "S-fp", conceptId: "C-fp", name: "Der Forschungsprozess", ordered: true, size, status: "complete", anchor: "Der Forschungsprozess", page: 23, members });
const ctxFor = (s: ItemSet) => ctxWith(s.members, {}, [s], [concept("C-fp", "Forschungsprozess", { kind: "Method" }), concept("C-sd", "Standardabweichung")]);
const draftOf = (s: ItemSet, text: string) => quickDrafts({ cues: [cue("S1", "set", text)] }, quickInput({ setIds: ["S-fp"] }), { L1: "L1", S1: "S-fp" }, ctxFor(s));
const setBlock = async (s: ItemSet): Promise<string> => {
  const r2: ItemReads = { ...reads, sets: async () => [s], facts: async (_u, ids) => (ids.includes("F-sd") ? [SD] : []) };
  const t = texts(await itemsIO(r2).quick.compose(ctxOf(), taskOf("qa:fp", "author_quick", quickInput({ setIds: ["S-fp"], factIds: ["F-sd"] })))).join("\n");
  return t.includes("SET: S1") ? t.slice(t.indexOf("SET: S1"), t.indexOf("===SET_END===")) : "";
};
async function draftAndBlock(): Promise<void> {
  console.log("§7 the list draft and the SET block agree (SYS10-8)");
  const fork = draftOf(listOf(FORK, 4), "Nenne die vier Schritte des Forschungsprozesses in der richtigen Reihenfolge.");
  const d = fork.drafts[0], secret = d?.draft.secret?.family === "set_recall" ? d.draft.secret : null;
  check("a fork's two members at POS 2 are ONE secret member named by the first, accepting both names; count 4, complete; both facts targeted",
    !!secret && eq(secret.members.map((m) => [m.position, m.label]), [[1, "Wundern, Raten, Fragen"], [2, "Forschungshypothese"], [3, "Operationalisierung"], [4, "Daten"]])
    && eq(secret.members[1].accept.map((a) => a.form), ["Forschungshypothese", "Forschungsfrage"]) && eq(d.draft.payload, { count: 4, ordered: true, complete: true })
    && eq(d.draft.targets.facts, ["F-w", "F-h", "F-q", "F-o", "F-d"]) && !d.reasons.length, [d?.reasons, secret?.members]);
  check("…its cue may not name the alternative either (the cue check holds every member's label)",
    (draftOf(listOf(FORK, 4), "Nenne die vier Schritte des Forschungsprozesses von der Forschungsfrage bis zu den Daten in der richtigen Reihenfolge.").drafts[0]?.reasons ?? []).some((r) => r.startsWith("answer_in_cue")));
  const forkBlock = await setBlock(listOf(FORK, 4));
  check("…the SET block lists the same recall members, COUNT 4",
    forkBlock.includes("COUNT: 4") && forkBlock.includes("MEMBERS: Wundern, Raten, Fragen ; Forschungshypothese ; Operationalisierung ; Daten"), forkBlock);
  const gap = draftOf(listOf(GAP, 5), "Nenne die Schritte des Forschungsprozesses in der richtigen Reihenfolge.");
  const g = gap.drafts[0], gs = g?.draft.secret?.family === "set_recall" ? g.draft.secret : null;
  check("POS 4 not askable: the recall asks 1–3 — payload complete false, no count —, the warning in the run's lines",
    !!gs && eq(gs.members.map((m) => m.position), [1, 2, 3]) && eq(g.draft.payload, { count: 3, ordered: true, complete: false }) && eq(g.draft.targets.facts, ["F-w", "F-t", "F-o"]) && !g.reasons.length
    && gap.warnings.includes("CUE S1 set: ordered set „Der Forschungsprozess“: positions 1–3, 5 — recall limited to 1–3"), [g?.reasons, gap.warnings]);
  check("…a cue naming the member outside the run still leaks it; the SET block lists 1–3 with COUNT „-“",
    (draftOf(listOf(GAP, 5), "Nenne die Schritte des Forschungsprozesses bis zur Interpretation in der richtigen Reihenfolge.").drafts[0]?.reasons ?? []).some((r) => r.startsWith("answer_in_cue"))
    && (await setBlock(listOf(GAP, 5))).includes("COUNT: -\nMEMBERS: Wundern, Raten, Fragen ; Theorie ; Operationalisierung"));
  const lone = listOf([step("F-w", 1, "Wundern, Raten, Fragen"), step("F-o", 3, "Operationalisierung")], 3);
  const none = draftOf(lone, "Nenne die Schritte des Forschungsprozesses in der richtigen Reihenfolge.");
  check("positions 1, 3: no draft, the warning instead, and no SET block",
    !none.drafts.length && none.warnings.includes("CUE S1 set: ordered set „Der Forschungsprozess“: positions 1, 3 — no recall (no 2 consecutive positions)") && (await setBlock(lone)) === "", none.warnings);
  const plain = listOf([step("F-w", 1, "Wundern, Raten, Fragen"), step("F-t", 2, "Theorie"), step("F-o", 3, "Operationalisierung")], 3);
  const p = draftOf(plain, "Nenne die drei Schritte des Forschungsprozesses in der richtigen Reihenfolge.").drafts[0];
  check("…distinct contiguous positions draft as before: every member at its POS, count 3, complete, no warning",
    p?.draft.secret?.family === "set_recall" && eq(p.draft.secret.members.map((m) => [m.position, m.label, m.accept.map((a) => a.form)]), [[1, "Wundern, Raten, Fragen", ["Wundern, Raten, Fragen"]], [2, "Theorie", ["Theorie"]], [3, "Operationalisierung", ["Operationalisierung"]]])
    && eq(p.draft.payload, { count: 3, ordered: true, complete: true }) && !p.warnings?.length);
  const kw = ctxWith([fact("F-mw", { conceptId: "C-kw", type: "classification", facet: "logic", setId: "S-kw", pos: null, subject: "Mittelwert", value: "", page: 4, anchor: "Mittelwert" }),
    fact("F-sw", { conceptId: "C-kw", type: "classification", facet: "logic", setId: "S-kw", pos: null, subject: "Standardabweichung", value: "", page: 4, anchor: "Standardabweichung" })], {},
  [], [concept("C-kw", "Deskriptive Statistik", { kind: "Method", kern: true })]);
  const S_KW: ItemSet = { id: "S-kw", conceptId: "C-kw", name: "Zwei deskriptive Kennwerte", ordered: false, size: 2, status: "complete", anchor: "Zwei deskriptive Kennwerte", page: 4,
    members: [...kw.facts.values()].filter((f) => f.setId === "S-kw") };
  const names = namesCueDraft({ ...kw, sets: new Map([["S-kw", S_KW]]) }, cue("S1", "set", "x"), "S-kw", ["set_values: x"]);
  check("`namesCueDraft`: a counted title with an adjective is quoted („Zwei deskriptive Kennwerte“ → „… zwei Elemente von „deskriptive Kennwerte“ …“)",
    names.built?.draft.text === "Nenne die zwei Elemente von „deskriptive Kennwerte“ mit ihren Namen.", names);
}

void (async () => {
  await reverseRedo();
  await draftAndBlock();
  finish("test-team-items-p9h5b.ts");
})();
