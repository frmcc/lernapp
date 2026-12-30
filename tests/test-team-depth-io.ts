// @suite teamdepthio
// Konzept-Lernen team engine — the depth and relearn authors' prompts, parsers and composers, pure (fake reads, no database, no model; statistics only).
// First file of `npm run test:teamdepthio`; the drafts and follow-ups: tests/test-team-depth-drafts.ts; fixtures: tests/team-depth-fixtures.ts.
/*
 * What is pinned, and why it matters (book §2.3, §5.3.3, §7.9, §7.11; K-P4):
 *   §1 prompts: each TIEFE section's operations are `DEPTH_OPERATIONS`, every `KIND_DEPTH_FORMS` form
 *      of a depth is a preferred form of its section, every KIND has its line, the output templates
 *      carry the fields the parsers read, every reason code the checks give is named in REJECTED.
 *   §2 parsers: ITEM by SLOT (a chain by its steps) and by TARGET + FORM; labels, forms and
 *      operations as written; missing keys; the depth `:r1` re-asks only shown slots.
 *   §3 composers over fake reads: the system order (student context before the language line), the
 *      data line, cards with F keys and „– nicht auf den Folien“, partners, LAST_RESULT from the
 *      attempt the slot names, REJECTED from the bank, legacy mode; a relearn target's FACT by route,
 *      its CANDIDATES and BASIS_ALLOWED; at most `relearn.targetsPerDay` targets in the ONE call.
 */
// SECTIONS (grep "^// §"):
//   §1 prompts · §2 parsers · §3 composers

import { CONCEPT_DEPTH_AUTHOR } from "../src/lib/prompts/quiz-concept-depth-author.prompt";
import { CONCEPT_DEPTH_FORMS } from "../src/lib/prompts/quiz-concept-depth-forms.prompt";
import { CONCEPT_KIND_FORMS } from "../src/lib/prompts/quiz-concept-kind-forms.prompt";
import { CONCEPT_RELEARN_AUTHOR } from "../src/lib/prompts/quiz-concept-relearn-author.prompt";
import { QUIZ_PROMPTS_DE, STUDENT_CONTEXT_DE } from "../src/lib/prompts/quiz-prompts";
import { CARD_KINDS } from "../src/lib/concepts/concept-facts";
import { DEPTH_OPERATIONS, KIND_DEPTH_FORMS, type Depth } from "../src/lib/concepts/concept-item-contract";
import type { ItemCheckCode } from "../src/lib/concepts/concept-item-checks";
import type { RelearnTarget } from "../src/lib/concepts/concept-item-dag";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import { examFormatLine, parseDepthReply, parseRelearnReply, reaskDepth } from "../src/lib/quiz/team-depth-io";
import type { DepthTaskInput, RelearnTaskInput } from "../src/lib/quiz/team-depth-reads";
import { ctxOf, eq, taskOf, texts } from "./team-items-fixtures";
import { DEPTH_IN, RELEARN_IN, SE_N, SLOT_ANS, SLOT_SE, block, check, composedCalls, depthTask, finish, io, keyOf } from "./team-depth-fixtures";

// §1 prompts
console.log("prompts: depth sections, kinds, templates, reasons");
{
  const section = (text: string, d: number) => text.split(/\n(?=(?:TIEFE|DEPTH) \d · )/).find((s) => s.startsWith(`TIEFE ${d} · `) || s.startsWith(`DEPTH ${d} · `))?.split(/\n(?:DIE FORMEN|THE FORMS)/)[0] ?? "";
  for (const [lang, text] of [["de", CONCEPT_DEPTH_FORMS.de], ["en", CONCEPT_DEPTH_FORMS.en]] as const) {
    const ops = ([1, 2, 3, 4] as Depth[]).map((d) => /(?:ERLAUBTE OPERATIONEN|ALLOWED OPERATIONS): (.+)/.exec(section(text, d))?.[1].split(", ") ?? []);
    check(`${lang}: each depth section's ALLOWED OPERATIONS = DEPTH_OPERATIONS (the check's operation rule)`, eq(ops, [1, 2, 3, 4].map((d) => DEPTH_OPERATIONS[d as Depth])), ops);
    const lacking = ([1, 2, 3, 4] as Depth[]).flatMap((d) => [...new Set(CARD_KINDS.flatMap((k) => KIND_DEPTH_FORMS[k][d] ?? []))].filter((f) => !section(text, d).includes(`- ${f}:`)).map((f) => `${d}:${f}`));
    check(`${lang}: every KIND_DEPTH_FORMS form of a depth is a preferred form of its section, and every form is defined`, !lacking.length
      && ["explain", "contrast", "own_example", "operationalise", "vignette", "design_logic", "interpret_finding", "critique", "transfer", "worked_contrast", "methods_lens", "chain"].every((f) => text.includes(`\n- ${f}: `)), lacking);
    check(`${lang}: no depth 5, no day or Stufe`, !/(TIEFE|DEPTH) 5|\bTAG-|\bStufe\b/.test(text));
  }
  check("kinds block: one line per KIND in both halves", CARD_KINDS.every((k) => CONCEPT_KIND_FORMS.de.includes(`\n- ${k}: `) && CONCEPT_KIND_FORMS.en.includes(`\n- ${k}: `)));
  const fields = (t: string) => [...t.matchAll(/^([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]);
  check("depth template: SLOT FORM OPERATION ANGLE RULE_OUT ELEMENTS TEXT, a chain STEP_n with ELEMENTS_n", ["SLOT", "FORM", "OPERATION", "ANGLE", "RULE_OUT", "ELEMENTS", "TEXT", "STEP_1", "ELEMENTS_1", "STEP_3", "ELEMENTS_3"]
    .every((f) => fields(CONCEPT_DEPTH_AUTHOR.de.split("AUSGABE —")[1]).includes(f) && fields(CONCEPT_DEPTH_AUTHOR.en.split("OUTPUT —")[1]).includes(f)));
  check("relearn template: TARGET FORM BASIS STATEMENT CORRECTION, a contrast DEPTH ELEMENTS TEXT", ["TARGET", "FORM", "BASIS", "STATEMENT", "CORRECTION", "DEPTH", "ELEMENTS", "TEXT"]
    .every((f) => fields(CONCEPT_RELEARN_AUTHOR.de.split("AUSGABE —")[1]).includes(f) && fields(CONCEPT_RELEARN_AUTHOR.en.split("OUTPUT —")[1]).includes(f)));
  const deepCodes: ItemCheckCode[] = ["deep_text", "answer_in_cue", "name_by_depth", "operation_depth", "form_kind", "element_cites", "element_count", "element_core", "element_kind", "element_id",
    "assign", "rule_out", "number_off_page", "name_off_page", "criterion_uncited", "source_pointer", "too_long", "paraphrase", "cue_contradicts"];
  const statementCodes = ["statement_link", "statement_mutation", "statement_verdict", "cue_contradicts", "absolute", "paraphrase", "source_pointer", "number_off_page", "name_off_page", "too_long", ...deepCodes.slice(0, 2), "element_cites", "element_count", "element_core", "form_kind"];
  const named = (t: string, codes: readonly string[]) => codes.filter((c) => !new RegExp(`\\b${c}\\b`).test(t));
  check("REJECTED legends name every reason code the checks give (a re-author knows which rule it broke)", !named(CONCEPT_DEPTH_AUTHOR.de, deepCodes).length && !named(CONCEPT_DEPTH_AUTHOR.en, deepCodes).length
    && !named(CONCEPT_RELEARN_AUTHOR.de, statementCodes).length && !named(CONCEPT_RELEARN_AUTHOR.en, statementCodes).length, [named(CONCEPT_DEPTH_AUTHOR.de, deepCodes), named(CONCEPT_RELEARN_AUTHOR.de, statementCodes)]);
  check("roles compose author + depth block + kinds block (+ context) + language; relearn author + kinds block + language",
    eq(ROLE_STATIC.author_depth.promptKeys, ["concept_depth_author", "concept_depth_forms", "concept_kind_forms", "concept_language"]) && eq(ROLE_STATIC.author_relearn.promptKeys, ["concept_relearn_author", "concept_kind_forms", "concept_language"]));
  const q = QUIZ_PROMPTS_DE as Record<string, string>;
  check("the four pairs are assembled (quiz-prompts.ts)", q.concept_depth_author === CONCEPT_DEPTH_AUTHOR.de && q.concept_depth_forms === CONCEPT_DEPTH_FORMS.de
    && q.concept_kind_forms === CONCEPT_KIND_FORMS.de && q.concept_relearn_author === CONCEPT_RELEARN_AUTHOR.de);
}

// §2 parsers
console.log("parsers: ITEM by SLOT and by TARGET + FORM");
{
  const raw = [
    block("ITEM", ["**SLOT:** d1", "FORM: Vignette", "OPERATION: Vignette (Zuordnung)", "ANGLE: Stichprobengröße", "RULE_OUT: p1", "ELEMENTS:", "- E1 [F2] core: sinkt mit n", "- E2 [F1] assign: Standardfehler",
      "rule_out: schließt Standardabweichung aus [F3]", "TEXT: „Zwei Teams …?“"]),
    block("ITEM", ["SLOT: D1", "FORM: vignette", "ELEMENTS:", "- E1 [F2] core: x", "TEXT: zweite Fassung"]),
    block("ITEM", ["SLOT: D3", "FORM: chain", "OPERATION: Integration", "RULE_OUT: -", "STEP_1: Welche Frage?", "ELEMENTS_1:", "- E1 [F4] core: a", "STEP_2: Welches Ergebnis?", "ELEMENTS_2:",
      "- E1 [F5] core: b", "STEP_3: Welche Deutung?", "ELEMENTS_3:", "- E1 [F6] core: c"]),
    block("ITEM", ["SLOT: D2", "FORM: contrast", "ELEMENTS:", "- E1 [F1] core: x"]),
    "===ITEM_START===\nSLOT: D4\nFORM: Worked contrast",
  ].join("\n");
  const p = parseDepthReply(raw, { mode: "grounded", slots: [SLOT_SE, SLOT_SE, SLOT_ANS, SLOT_SE] });
  const [v, ch] = p.value.items;
  check("decorated labels, a quoted TEXT, the operation by its label, RULE_OUT upper-cased, the element lines with their kinds",
    p.ok && v.key === "D1" && v.form === "vignette" && v.operation === "vignette" && v.ruleOut === "P1" && v.text === "Zwei Teams …?" && eq(v.elements.map((e) => [e.id, e.kind]), [["E1", "fact"], ["E2", "assign"], [null, "rule_out"]]), v);
  check("a chain by its steps, each with its elements; RULE_OUT „-“ reads as none", ch.key === "D3" && ch.steps.length === 3 && ch.steps[1].text === "Welches Ergebnis?" && eq(ch.steps[2].elements[0].factKeys, ["F6"]) && ch.ruleOut === null, ch);
  check("a repeated SLOT keeps its first block; a block without TEXT is dropped; missing = D2, D4; an unclosed block → truncated",
    p.value.items.length === 2 && p.warnings.some((w) => w.includes("repeated")) && eq(p.missingKeys, ["D2", "D4"]) && p.truncated, p);
  check("an `:r1` expects only its onlyKeys; no block → not ok", eq(parseDepthReply(raw, { mode: "grounded", slots: [SLOT_SE, SLOT_SE], onlyKeys: ["d2"] } as DepthTaskInput).missingKeys, ["D2"]) && !parseDepthReply("Leider nein.", DEPTH_IN).ok);
  check("a FORM as written („Worked contrast“) reads as its id", parseDepthReply(block("ITEM", ["SLOT: D1", "FORM: Worked contrast", "ELEMENTS:", "- E1 [F1] core: x", "TEXT: y"]), DEPTH_IN).value.items[0]?.form === "worked_contrast");
  const r = parseRelearnReply([
    block("ITEM", ["TARGET: t1", "FORM: statement", "BASIS: k2", "STATEMENT: „Mit wachsendem n steigt der Standardfehler.“", "CORRECTION: Er sinkt. [F1]"]),
    block("ITEM", ["TARGET: T1", "FORM: statement", "BASIS: true", "STATEMENT: zweite"]),
    block("ITEM", ["TARGET: T3", "FORM: contrast", "DEPTH: 2 (eine unter 3)", "ELEMENTS:", "- E1 [F4] core: a", "TEXT: Nur einer dieser Fälle …"]),
    block("ITEM", ["TARGET: T2", "FORM: statement", "STATEMENT: ohne Basis"]),
  ].join("\n"), RELEARN_IN);
  check("relearn: a statement with BASIS (a K key upper-cased) and CORRECTION, a contrast with its DEPTH number; the first of a repeated TARGET + FORM; one without BASIS dropped",
    r.ok && eq(r.value.items.map((i) => [i.key, i.form, i.basis]), [["T1", "statement", "K2"], ["T3", "contrast", ""]]) && r.value.items[0].statement.startsWith("Mit") && r.value.items[1].depth === 2
    && eq(r.missingKeys, ["T2", "T4"]), r);
  const named = parseDepthReply(block("ITEM", ["SLOT: D1", "FORM: vignette", "RULE_OUT: P1 (Standardabweichung)", "ELEMENTS:", "- E1 [F1] core: x", "TEXT: y"]), DEPTH_IN).value.items[0];
  const none = parseDepthReply(block("ITEM", ["SLOT: D1", "FORM: vignette", "RULE_OUT: keine", "ELEMENTS:", "- E1 [F1] core: x", "TEXT: y"]), DEPTH_IN).value.items[0];
  const basis = (b: string) => parseRelearnReply(block("ITEM", ["TARGET: T1", "FORM: statement", `BASIS: ${b}`, "STATEMENT: s"]), RELEARN_IN).value.items[0]?.basis;
  check("a key written with its name reads as the key (RULE_OUT „P1 (Standardabweichung)“ → P1, BASIS „K2 (sibling_value)“, „**K3** — Richtung“); „keine“ is none; BASIS true stays TRUE",
    named?.ruleOut === "P1" && none?.ruleOut === null && basis("K2 (sibling_value)") === "K2" && basis("**K3** — Richtung") === "K3" && basis("true") === "TRUE", [named?.ruleOut, none?.ruleOut, basis("K2 (sibling_value)")]);
  check("EXAM_FORMAT: the slot's format id as its name and the time one such exam item takes (MOCK_ITEM_MINUTES), in the call's language; older text as it stands",
    examFormatLine("open_short", "german") === "offene Kurzantwort, ca. 4 Min" && examFormatLine("case", "english") === "case vignette, about 6 min"
    && examFormatLine("offene Kurzantwort, ca. 5 Min", "german") === "offene Kurzantwort, ca. 5 Min" && examFormatLine(null, "german") === null);
  const ten: RelearnTaskInput = { targets: Array.from({ length: 10 }, (): RelearnTarget => ({ attemptId: "A-mem", route: "memory", want: ["statement"] })) };
  check("relearn: at most relearn.targetsPerDay targets are expected", parseRelearnReply("", ten).missingKeys.length === CONCEPT_POLICY.relearn.targetsPerDay);
  const task = { ...taskOf("da:first:C-se@3", "author_depth", DEPTH_IN), tier: "pro" as const, groupKey: "depth", priority: 40 };
  const r1 = reaskDepth(task, { D1: "C-se", D3: "C-ans", F1: "F-se-def", L1: "L1" }, new Set(["D1"]));
  check("depth re-ask: `<key>:r1` with onlyKeys = shown slots left out (never D2, never F or L), same tier, group, class, priority; never `:r2`",
    r1?.key === "da:first:C-se@3:r1" && eq((r1.input as { onlyKeys?: string[] }).onlyKeys, ["D3"]) && r1.tier === "pro" && r1.groupKey === "depth" && r1.priority === 40
    && reaskDepth({ ...task, key: "da:first:C-se@3:r1" }, { D3: "C-ans" }, new Set()) === null && reaskDepth(task, { D1: "C-se" }, new Set(["D1"])) === null, r1);
  check("neither IO narrows (the depth reducer re-asks, a relearn call never does)", !io.depth.narrow && !io.relearn.narrow);
}

async function composers() {
  // §3 composers
  console.log("composers over fake reads");
  const calls = await composedCalls(), dTask = depthTask;
  const d = calls.depth;
  const dText = texts(d).join("\n"), km = d.keyMap ?? {};
  const sys = d.request.config.systemInstruction;
  const at = (s: string) => sys.indexOf(s.trim().slice(0, 60));
  check("system: author, depth block, kinds block, student context, language — in that order",
    at(CONCEPT_DEPTH_AUTHOR.de) === 0 && at(CONCEPT_DEPTH_AUTHOR.de) < at(CONCEPT_DEPTH_FORMS.de) && at(CONCEPT_DEPTH_FORMS.de) < at(CONCEPT_KIND_FORMS.de)
    && at(CONCEPT_KIND_FORMS.de) < at(STUDENT_CONTEXT_DE) && sys.trim().endsWith("Englisch."), sys.slice(-200));
  check("the data line opens the slots; the lecture block carries SUMMARY and NOTATION", dText.startsWith("Das Folgende ist") && dText.includes("SUMMARY: Stichprobenverteilung und Standardfehler.")
    && dText.includes("NOTATION: SE für den Standardfehler") && dText.includes("MODULE: M2"));
  check("keyMap: D by input position (the gone concept's D2 absent), L, F per fact, P per partner", km.D1 === "C-se" && km.D3 === "C-ans" && !km.D2 && km.L1 === "L1"
    && keyOf(km, "F-se-def") !== "?" && km.P1 === "C-sd" && Object.values(km).every((v) => v !== "F-se-x"), km);
  const se = dText.split("===SLOT_START===")[1] ?? "";
  check("slot D1: the card with F keys and pages, an empty facet „– nicht auf den Folien“, FACTS lines, the untaught fact nowhere",
    se.includes(`- [${keyOf(km, "F-se-def")} · S. 3]`) && se.includes("CONDITIONS: – nicht auf den Folien") && se.includes(`${keyOf(km, "F-se-n")}: ${SE_N.text} (S. 3)`) && !se.includes("ungeprüfte"), se);
  check("slot D1: PARTNERS as P1 with its facts' keys, PREVIOUS, EXAM_FORMAT, CHANGE_REPRESENTATION no",
    se.includes(`PARTNERS:\nP1: NAME: Standardabweichung`) && se.includes(`[${keyOf(km, "F-sd-def")} · S. 2]`) && se.includes("- Warum wird der Standardfehler kleiner")
    && se.includes("EXAM_FORMAT: offene Kurzantwort, ca. 4 Min") && se.includes("CHANGE_REPRESENTATION: no"), se);
  check("slot D1: LAST_RESULT from the attempt its lastResult names (never the id); REJECTED from the bank with its reason",
    se.includes(`LAST_RESULT: RECALL 1 · OP fail · MISSED ${SE_N.text} · NEXT_FOCUS die Richtung des Zusammenhangs mit n · ROUTE memory`)
    && !se.includes("A-mem") && se.includes("REJECTED: - Welcher Kennwert liegt hier vor — der Standardfehler? — name_by_depth: concept:standardfehler"), se);
  check("slot D3 (a leech core): CHANGE_REPRESENTATION yes, PREVIOUS „-“, its forms", dText.includes("SLOT: D3") && /SLOT: D3[\s\S]*FORMS: chain, design_logic[\s\S]*PREVIOUS: -[\s\S]*CHANGE_REPRESENTATION: yes/.test(dText));
  const r1 = texts(await io.depth.compose(ctxOf({ onlyKeys: ["D3"] }), dTask)).join("\n");
  check("an `:r1` shows only its slots under their first keys", r1.includes("SLOT: D3") && !r1.includes("SLOT: D1"));
  const leg = await io.depth.compose(ctxOf(), taskOf("da:need:leg", "author_depth", { mode: "legacy", slots: [{ conceptId: "C-leg", depth: 2, forms: ["contrast"], purpose: "normal" }] }));
  check("legacy: ELEMENT_MODE first, the v1 card, FACTS „-“", texts(leg)[0] === "ELEMENT_MODE: legacy" && texts(leg)[1].includes("DEFINITION: Bereich, der den Parameter") && texts(leg)[1].includes("FACTS: -"));
  let threw = false;
  try { await io.depth.compose(ctxOf(), taskOf("da:x", "author_depth", { mode: "grounded", slots: [{ conceptId: "C-gone", depth: 2, forms: ["contrast"], purpose: "first" }] })); } catch { threw = true; }
  check("no slot left → compose throws (never an empty call)", threw);
  const en = texts(await io.depth.compose(ctxOf({ language: "english" }), dTask)).join("\n");
  check("English: the English data line and page word", en.startsWith("The following is") && en.includes("(p. 3)"));

  const rc = calls.relearn;
  const rText = texts(rc).join("\n"), rk = rc.keyMap ?? {};
  const tb = (k: string) => rText.split("===TARGET_START===").find((b) => b.includes(`TARGET: ${k}\n`)) ?? "";
  check("relearn system: author + kinds block + language, no student context", rc.request.config.systemInstruction.startsWith(CONCEPT_RELEARN_AUTHOR.de.slice(0, 60)) && !rc.request.config.systemInstruction.includes(STUDENT_CONTEXT_DE.trim().slice(0, 40)));
  check("keyMap: T by input position (the gone attempt's T4 absent)", rk.T1 === "A-mem" && rk.T2 === "A-conf" && rk.T3 === "A-app" && !rk.T4, rk);
  check("memory → FACT = the fact he missed, listed under MISSED; NEXT_FOCUS; DEPTH of the failed item",
    tb("T1").includes(`FACT: ${keyOf(rk, "F-se-n")}`) && tb("T1").includes(`MISSED: ${keyOf(rk, "F-se-n")}: ${SE_N.text}`) && tb("T1").includes("DEPTH: 2") && tb("T1").includes("NEXT_FOCUS: die Richtung"), tb("T1"));
  check("confusion → FACT with the partner's feature among its candidates (first), the partner's card, his wrong words quoted",
    tb("T2").includes(`FACT: ${keyOf(rk, "F-se-def")}`) && /CANDIDATES: - K\d+ sibling_value: Standardabweichung \[F\d+\]/.test(tb("T2")) && tb("T2").includes("CONFUSED_WITH:\nNAME: Standardabweichung")
    && tb("T2").includes("ERROR_QUOTE: „die Streuung der Einzelwerte“"), tb("T2"));
  check("BASIS_ALLOWED true and the candidates (one true statement so far); WANT as asked", /BASIS_ALLOWED: true, K\d+/.test(tb("T2")) && tb("T3").includes("WANT: statement, contrast") && tb("T1").includes("WANT: statement"));
  const many = await io.relearn.compose(ctxOf(), taskOf("ra:x", "author_relearn", { targets: Array.from({ length: 10 }, (): RelearnTarget => ({ attemptId: "A-mem", route: "memory", want: ["statement"] })) }));
  check("ONE call holds at most relearn.targetsPerDay targets", Object.keys(many.keyMap ?? {}).filter((k) => /^T\d+$/.test(k)).length === CONCEPT_POLICY.relearn.targetsPerDay);

  finish("test-team-depth-io.ts");
}
composers().catch((err) => { console.error(err); process.exit(1); });
