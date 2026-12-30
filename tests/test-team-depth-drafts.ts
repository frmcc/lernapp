// @suite teamdepthio
// Konzept-Lernen team engine — the depth roles' code decisions and follow-ups, pure (no database, no model; statistics only).
// Second file of `npm run test:teamdepthio`; fixtures: tests/team-depth-fixtures.ts.
/*
 * What is pinned, and why it matters (book §5.3.1, §5.3.3, §7.9, §7.11; K-R4, K-R8, K-P4):
 *   §4 drafts: code's depth, elements (unknown keys, K-R4 replacement), rule-out partner, chain steps,
 *      the authoring checks by depth; a statement's verdict and mutation from its BASIS, no verdict
 *      in its text; a contrast one depth lower that may name its concept.
 *   §5 follow-ups: ONE re-author for a slot's first rejection, none after its second, and never a
 *      second relearn call a study day.
 */
// SECTIONS (grep "^// §"):
//   §4 drafts · §5 follow-ups

import { parseDepthReply, parseRelearnReply } from "../src/lib/quiz/team-depth-io";
import { depthScope, relearnScope } from "../src/lib/quiz/team-depth-reads";
import { authorFollowUps, depthDrafts, relearnDrafts, verdictLeak } from "../src/lib/team/team-depth-reducers";
import { depthRedoTask } from "../src/lib/team/team-depth-rejections";
import { eq, taskOf } from "./team-items-fixtures";
import {
  DEPTH_IN, DRAFT_CTX, RELEARN_IN, SD_DEF, SE_N, SLOT_ANS, SLOT_SE, block, check, composedCalls, finish, keyOf, reads,
} from "./team-depth-fixtures";

async function drafts() {
  const calls = await composedCalls();
  const km = calls.depth.keyMap ?? {}, rk = calls.relearn.keyMap ?? {}, c = DRAFT_CTX;
  // §4 drafts
  console.log("drafts: code's elements, depth and checks");
  const scope = await depthScope(reads, "u1", DEPTH_IN);
  const F = (id: string) => keyOf(km, id);
  const vignette = (text: string, extra: string[] = []) => block("ITEM", ["SLOT: D1", "FORM: vignette", "OPERATION: vignette", "RULE_OUT: P1", "ELEMENTS:",
    `- E1 [${F("F-se-n")}] core: der Standardfehler sinkt mit wachsendem Stichprobenumfang`, `- E2 [${F("F-se-def")}] assign: Standardfehler`,
    `rule_out: schließt Standardabweichung aus mit dem Merkmal Streuung der Einzelwerte [${F("F-sd-def")}]`, ...extra, `TEXT: ${text}`]);
  const good = "Zwei Teams schätzen denselben Mittelwert der Population: Team A zieht Stichproben mit 20 Personen, Team B mit 200. Die Mittelwerte von Team B liegen enger beieinander. Welcher Kennwert erfasst diese Enge — und warum nicht die Standardabweichung?";
  const built = depthDrafts(parseDepthReply(vignette(good), DEPTH_IN).value, scope, km, c);
  const g = built.drafts[0], gs = g.draft.secret as { family: string; elements: { id: string; kind: string; factIds: string[]; text: string }[]; ruleOut: string | null };
  check("a depth-3 vignette with its assignment and rule-out passes every check", built.drafts.length === 1 && !g.reasons.length, g.reasons);
  check("…code's depth, form, operation, exam format, lane depth, the core as its unit, the cited facts (the partner's too), ruleOut = the partner",
    g.draft.family === "deep" && g.draft.depth === 3 && g.draft.form === "vignette" && g.draft.operation === "vignette" && g.draft.lane === "depth" && g.draft.examFormat === SLOT_SE.examFormat
    && eq(g.draft.targets.primary, { kind: "core", id: "C-se" }) && g.draft.targets.facts.includes("F-sd-def") && gs.ruleOut === "C-sd" && g.draft.dedupeKey === "d:C-se:3:T-d:D1" && g.prefix === "d:C-se:3:", g.draft);
  check("…the assign element means the concept; the rule-out line is R1; a meaning off its facts is replaced by them (K-R4)",
    gs.elements[1].kind === "assign" && gs.elements[1].text === "Standardfehler" && gs.elements[2].id === "R1" && gs.elements[2].kind === "rule_out"
    && gs.elements[2].text === SD_DEF.text && built.warnings.some((w) => w.includes("R1: meaning replaced")), gs.elements);
  const named = depthDrafts(parseDepthReply(vignette(good.replace("Welcher Kennwert", "Ist es der Standardfehler, der")), DEPTH_IN).value, scope, km, c).drafts[0];
  check("depth 3 naming the concept → name_by_depth", named.reasons.some((r) => r.startsWith("name_by_depth: concept")), named.reasons);
  const noAssign = depthDrafts(parseDepthReply(vignette(good).replace(/- E2 .*assign.*\n/, `- E2 [${F("F-se-def")}] detail: der Standardfehler ist die Streuung der Stichprobenmittelwerte\n`), DEPTH_IN).value, scope, km, c).drafts[0];
  check("a vignette without its assign element → assign", noAssign.reasons.some((r) => r.startsWith("assign:")), noAssign.reasons);
  const odd = depthDrafts(parseDepthReply(vignette(good).replace("RULE_OUT: P1", "RULE_OUT: P7").replace("OPERATION: vignette", "OPERATION: Transfer")
    .replace(`- E1 [${F("F-se-n")}]`, "- E1 [F99]"), DEPTH_IN).value, scope, km, c).drafts[0];
  check("an unknown F key, a RULE_OUT that is no partner, an operation above the depth → element_cites ?F99, rule_out, operation_depth",
    ["element_cites: E1: ?F99", "rule_out: P7", "operation_depth: transfer@3"].every((x) => odd.reasons.some((r) => r.startsWith(x))), odd.reasons);
  const chainRaw = block("ITEM", ["SLOT: D3", "FORM: chain", "OPERATION: integration", "RULE_OUT: -",
    "STEP_1: Anscombe stellte vier Datensätze zusammen. Welche Frage verfolgte er damit, und wie war sein Vorgehen angelegt?", "ELEMENTS_1:", `- E1 [${F("F-ans-des")}] core: vier Datensätze mit gleichen Mittelwerten und Korrelationen`,
    "STEP_2: Welches Ergebnis zeigte der Blick auf die Streudiagramme?", "ELEMENTS_2:", `- E1 [${F("F-ans-res")}] core: die Streudiagramme unterscheiden sich deutlich`,
    "STEP_3: Was folgt daraus für die Auswertung von Daten?", "ELEMENTS_3:", `- E1 [${F("F-ans-int")}] core: Kennwerte allein beschreiben die Form eines Zusammenhangs nicht`]);
  const ch = depthDrafts(parseDepthReply(chainRaw, DEPTH_IN).value, scope, km, c).drafts[0];
  const cs = ch.draft.secret as { family: string; steps: { id: string; text: string; elements: { id: string }[] }[] };
  check("a study chain: steps S1…S3 each with its own E1, the text = step 1, the step count public", ch.draft.family === "chain" && eq(cs.steps.map((s) => s.id), ["S1", "S2", "S3"])
    && cs.steps.every((s) => s.elements[0].id === "E1") && ch.draft.text === cs.steps[0].text && eq(ch.draft.payload, { steps: 3 }) && !ch.reasons.some((r) => r.startsWith("form_kind")), ch.reasons);
  const one = depthDrafts(parseDepthReply(block("ITEM", ["SLOT: D3", "FORM: chain", "OPERATION: integration", "STEP_1: Welche Frage verfolgte Anscombe mit seinen Datensätzen?", "ELEMENTS_1:",
    `- E1 [${F("F-ans-des")}] core: vier Datensätze`]), DEPTH_IN).value, scope, km, c).drafts[0];
  check("a chain of one step → form_kind", one.reasons.some((r) => r.startsWith("form_kind: chain steps 1")), one.reasons);
  check("a SLOT the call never showed is no draft", depthDrafts(parseDepthReply(vignette(good).replace("SLOT: D1", "SLOT: D2"), DEPTH_IN).value, scope, km, c).drafts.length === 0);
  const legScope = await depthScope(reads, "u1", { mode: "legacy", slots: [{ conceptId: "C-leg", depth: 3, forms: ["vignette"], purpose: "normal" }] });
  const lg = depthDrafts(parseDepthReply(block("ITEM", ["SLOT: D1", "FORM: vignette", "OPERATION: vignette", "ELEMENTS:", "- E1 core: breiter bei kleinem n", "- E2 assign: Konfidenzintervall",
    "TEXT: Zwei Studien berichten denselben Mittelwert, die eine mit 30, die andere mit 300 Personen. Welcher Bereich ist bei der ersten breiter — und warum?"]), { mode: "legacy", slots: legScope.slots.map((s) => s.slot) }).value,
    legScope, { D1: "C-leg" }, c).drafts[0];
  check("legacy: elements without facts, the assignment kept, graded as legacy", lg?.draft.gradingMode === "legacy" && eq((lg.draft.secret as { elements: { kind: string }[] }).elements.map((e) => e.kind), ["legacy", "assign"]) && !lg.reasons.length, lg);

  const rscope = (await relearnScope(reads, "u1", RELEARN_IN)).targets;
  const K = (kind: string) => keyOf(rk, rscope[1].candidates.find((x) => x.kind === kind)?.id ?? "?", "K");
  const rel = (fields: string[]) => relearnDrafts(parseRelearnReply(block("ITEM", fields), RELEARN_IN).value, rscope, rk, c);
  const t1 = rel(["TARGET: T1", "FORM: statement", "BASIS: true", "STATEMENT: Mit wachsendem Stichprobenumfang sinkt der Standardfehler.", `CORRECTION: Er fällt, weil mehr Personen den Mittelwert stabilisieren. [${keyOf(rk, "F-se-n")}]`]).drafts[0];
  const st = t1.draft.secret as { verdict: string; mutation: string | null; factId: string; correction: { text: string } };
  check("statement BASIS true: verdict true, no mutation, code's fact, form relearn, the fact its unit; a correction off the facts → the fact's text",
    !t1.reasons.length && st.verdict === "true" && st.mutation === null && st.factId === "F-se-n" && t1.draft.family === "statement" && t1.draft.form === "relearn"
    && eq(t1.draft.targets.primary, { kind: "fact", id: "F-se-n" }) && st.correction.text === SE_N.text && t1.draft.dedupeKey === "r:statement:A-mem:T-d", [t1.reasons, st]);
  const t2 = rel(["TARGET: T2", "FORM: statement", `BASIS: ${K("sibling_value")}`, "STATEMENT: Die Standardabweichung ist die Streuung der Stichprobenmittelwerte um den Mittelwert der Population.", "CORRECTION: Das ist der Standardfehler. [F1]"]).drafts[0];
  check("statement on a candidate: verdict false with its mutation kind", (t2.draft.secret as { verdict: string }).verdict === "false" && (t2.draft.secret as { mutation: string }).mutation === "sibling_value"
    && !t2.reasons.some((r) => r.startsWith("statement_mutation: BASIS")), t2.reasons);
  const bad = rel(["TARGET: T2", "FORM: statement", "BASIS: K99", "STATEMENT: Warum ist es falsch, dass die Standardabweichung die Streuung der Mittelwerte beschreibt?"]).drafts[0];
  check("a basis not allowed and a verdict given away → statement_mutation, statement_verdict", bad.reasons.some((r) => r.startsWith("statement_mutation: BASIS K99")) && bad.reasons.some((r) => r.startsWith("statement_verdict")), bad.reasons);
  check("verdictLeak: a question, „es ist falsch, dass“, „es stimmt nicht, dass“, „falsch/richtig ist, dass“, „nicht zutreffend ist“, „angeblich“, “it is not the case that”, “true or false” — never a plain content word",
    ["Sinkt er?", "Es ist falsch, dass er sinkt.", "Angeblich sinkt er.", "It is true that it shrinks.", "True or false: it shrinks.", "Es stimmt nicht, dass der Median robust ist.",
      "Falsch ist, dass die Varianz sinkt.", "Richtig ist, dass n wächst.", "Nicht zutreffend ist die Annahme, dass der SE wächst.", "Es trifft nicht zu, dass der SE wächst.",
      "Stimmt nicht: der SE sinkt.", "It is not the case that the SE grows."].every((s) => verdictLeak(s).length)
    && !verdictLeak("Der richtig berechnete Standardfehler sinkt mit n.").length && !verdictLeak("The null hypothesis is true in the population.").length
    && !verdictLeak("Der Median stimmt nicht mit dem Mittelwert überein.").length && !verdictLeak("Die Varianz ist richtig, wenn man durch n teilt.").length);
  const ct = rel(["TARGET: T3", "FORM: contrast", "DEPTH: 3", "ELEMENTS:", `- E1 [${keyOf(rk, "F-ans-int")}] core: Kennwerte allein beschreiben die Form eines Zusammenhangs nicht`,
    `- E2 [${keyOf(rk, "F-ans-res")}] detail: die Streudiagramme unterscheiden sich deutlich`,
    "TEXT: Anscombe zeigte es: Zwei Forschende vergleichen Datensätze. Die eine prüft nur Mittelwerte und Korrelationen, der andere zeichnet zusätzlich Streudiagramme. Wer geht im Sinne des Befunds vor — und warum?"]);
  const cd = ct.drafts[0];
  check("contrast: a worked contrast one depth below the failed one (code's, not the reply's), differentiation, the core as its unit; naming its concept is allowed",
    cd?.draft.family === "deep" && cd.draft.form === "worked_contrast" && cd.draft.depth === 2 && cd.draft.operation === "differentiation" && eq(cd.draft.targets.primary, { kind: "core", id: "C-ans" })
    && !cd.reasons.some((r) => r.startsWith("name_by_depth")) && ct.warnings.some((w) => w.includes("DEPTH 3, code's 2 kept")), [cd?.reasons, ct.warnings]);
  check("a form the target's WANT did not ask is no draft", rel(["TARGET: T1", "FORM: contrast", "ELEMENTS:", "- E1 [F1] core: x", "TEXT: y"]).drafts.length === 0);

  // §5 follow-ups
  console.log("follow-ups: one re-author, one relearn call a day");
  const origin = { ...taskOf("da:need:C-se@3-C-ans@3", "author_depth", DEPTH_IN), priorityClass: 3, priority: 0 };
  const redo = depthRedoTask(origin, [{ prefix: "d:C-ans:3:", ref: "D3", itemId: "i3", count: 1 }, { prefix: "d:C-se:3:", ref: "D1", itemId: "i1", count: 2 }]);
  check("a slot's first rejection → ONE `da:redo:<key>` with that slot as asked; a second rejection is not asked again",
    redo?.key === "da:redo:da:need:C-se@3-C-ans@3" && redo.role === "author_depth" && redo.groupKey === "depth" && redo.priorityClass === 3 && eq(redo.input.slots, [SLOT_ANS]) && redo.input.mode === "grounded"
    && depthRedoTask(origin, [{ prefix: "d:C-se:3:", ref: "D1", itemId: "i1", count: 2 }]) === null, redo);
  check("…an `:r1`'s re-author is `da:redo:<base>:r`, never itself an `:r1`", depthRedoTask({ ...origin, key: `${origin.key}:r1` }, [{ prefix: "p", ref: "D3", itemId: "i", count: 1 }])?.key === `da:redo:${origin.key}:r`);
  const deepFu = authorFollowUps(origin, Array.from({ length: 9 }, (_, i) => ({ itemId: `i${i}`, family: "deep" as const })), [{ prefix: "p", ref: "D3", itemId: "x", count: 1 }]);
  check("depth: blind checks in solve mode (≤ 8 deep a call), then the re-author", eq(deepFu.map((t) => t.role), ["item_check", "item_check", "author_depth"])
    && deepFu.every((t) => t.role !== "item_check" || (t.input as { mode?: string }).mode === "solve") && (deepFu[0].input as { itemIds: string[] }).itemIds.length === 8);
  const relFu = authorFollowUps({ ...taskOf("ra:2026-10-12", "author_relearn", RELEARN_IN), priorityClass: 3, priority: 0 }, [{ itemId: "s1", family: "statement" }, { itemId: "c1", family: "deep" }],
    [{ prefix: "r:statement:A-conf:", ref: "A-conf", itemId: "s2", count: 1 }]);
  check("relearn: only the blind checks — never a second author_relearn call the same study day (K-P4)", relFu.length === 1 && relFu[0].role === "item_check" && relFu[0].key === "chk:ra:2026-10-12:solve:0", relFu);

  finish("test-team-depth-drafts.ts");
}
drafts().catch((err) => { console.error(err); process.exit(1); });
