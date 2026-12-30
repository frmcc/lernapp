// @suite teamitemsio
// Konzept-Lernen team engine — the item roles' parsers and composers, pure (fake reads, no database, no model; statistics only).
// First file of `npm run test:teamitemsio`; the drafts, acceptance and rejection loop: tests/test-team-items-drafts.ts; fixtures: tests/team-items-fixtures.ts.
/*
 * What is pinned, and why it matters (book §2.10, §4.9, §7.8, §7.10, §7.15):
 *   §1 parsers: CUE (FOR+FORM), ITEM (TARGET) and RESULT (ITEM, fields by mode) on good, decorated,
 *      truncated, repeated and incomplete replies; their missing keys. The follow-ups: the ONE
 *      `:r1` re-asks only keys the call SHOWED (its keyMap) and left unanswered, never an `:r2`;
 *      the one pro re-run of a failed flash call keeps an `:r1`'s restriction.
 *   §2 composers over fake reads: every block behind the concept_team_data line with its label, the
 *      forms code asks per fact, lists and briefs only when their facts hold, the REJECTED lines of a
 *      redo, the keyMap, a `:r1` showing its keys under their first numbers; closed CANDIDATES and
 *      BASIS_ALLOWED; the blind check never sees a key, an element or a WHY — its candidate list
 *      merges the key with its own names, the option letters are shuffled per item, the world lens
 *      has no CONTEXT, an equivalence TERM goes behind the answer line; {OPERATIONS} filled.
 *   P8b (first Abo item preview): KEY_ALT parsed as one optional term; a list's MEMBERS by their
 *      SUBJECT whatever side their TYPE keys; the check's CONTEXT shows a member with its list.
 */
// SECTIONS (grep "^// §"):
//   §1 parsers and follow-ups · §2 composers

import { CONCEPT_QUICK_AUTHOR } from "../src/lib/prompts/quiz-concept-quick-author.prompt";
import { CONCEPT_CLOSED_AUTHOR } from "../src/lib/prompts/quiz-concept-closed-author.prompt";
import { CONCEPT_ITEM_CHECK } from "../src/lib/prompts/quiz-concept-item-check.prompt";
import { QUIZ_PROMPTS_DE, QUIZ_PROMPTS_EN } from "../src/lib/prompts/quiz-prompts";
import { ROLE_STATIC } from "../src/lib/concepts/concept-team-contract";
import { COGNITIVE_OPS } from "../src/lib/quiz/quiz-level-specs";
import { parseCheckReply, parseClosedReply, parseQuickReply, proRerunTask, reaskTask } from "../src/lib/quiz/team-items-parse";
import { cueFormsFor, quickKeys, type ClosedTaskInput, type ItemCheckTaskInput, type QuickTaskInput } from "../src/lib/quiz/team-items-reads";
import { itemsIO, optionLetters } from "../src/lib/quiz/team-items-io";
import { keyLineOf } from "../src/lib/team/team-item-acceptance";
import { ALPHA, K_COV, K_MD_DROP, K_RANGE, LONG, SD, check, ctxOf, dataLineDe, eq, finish, io, reads, stored, targetsOf, taskOf, texts, throwsAsync } from "./team-items-fixtures";

// §1 parsers and follow-ups
console.log("parsers: CUE, ITEM, RESULT");
{
  const input: QuickTaskInput = { lectureId: "L1", factIds: ["F-sd", "F-md", "F-alpha"], setIds: ["S-sk"], studyIds: ["C-ans"], coreIds: ["C-sd"] };
  check("quick keys by input position: F per fact, S per set, U per study or core unit (a unit in both once)",
    eq(quickKeys(input), { facts: [["F1", "F-sd"], ["F2", "F-md"], ["F3", "F-alpha"]], sets: [["S1", "S-sk"]], units: [["U1", "C-ans"], ["U2", "C-sd"]] })
    && eq(quickKeys({ ...input, coreIds: ["C-ans"] }).units, [["U1", "C-ans"]]));
  const raw = [
    "Hier die Karten:", "===CUE_START===", "**FOR:** f1", "FORM: reverse", "TEXT: „Welches Streuungsmaß ist die Quadratwurzel der Varianz?“", "ALT: SD ; Sigma ; -", "===CUE_END===",
    "===CUE_START===", "FOR: F1", "FORM: forward", "TEXT: Standardabweichung – was ist sie? Ein Satz.", "ALT: -", "===CUE_END===",
    "===CUE_START===", "FOR: F1", "FORM: forward", "TEXT: zweite Fassung", "ALT: -", "===CUE_END===",
    "===CUE_START===", "FOR: S1", "FORM: set", "TEXT: Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", "ALT: -", "===CUE_END===",
    "===CUE_START===", "FOR: U1", "FORM: brief", "TEXT: x", "===CUE_END===",
    "===CUE_START===", "FOR: U2", "FORM: core", "TEXT:", "===CUE_END===",
    "===CUE_START===", "FOR: F3", "FORM: reverse", "TEXT: Wie hoch ist Cronbachs Alpha der Skala?",
  ].join("\n");
  const p = parseQuickReply(raw, input);
  check("good, decorated and quoted blocks parse; ALT splits on „;“ with „-“ as none; the key upper-cased",
    p.ok && eq(p.value.cues.map((c) => [c.key, c.form]), [["F1", "reverse"], ["F1", "forward"], ["S1", "set"]]) && eq(p.value.cues[0].alt, ["SD", "Sigma"])
    && p.value.cues[0].text === "Welches Streuungsmaß ist die Quadratwurzel der Varianz?", p.value.cues);
  check("a repeated FOR+FORM keeps the first; an unknown FORM and an empty TEXT are dropped with a warning",
    p.value.cues[1].text.startsWith("Standardabweichung") && p.warnings.some((w) => w.includes("repeated")) && p.warnings.filter((w) => w.includes("unusable")).length === 2, p.warnings);
  check("missing keys = asked keys without a usable cue (F2, F3 cut off, U1, U2); an unclosed block marks the reply truncated",
    eq(p.missingKeys, ["F2", "F3", "U1", "U2"]) && p.truncated, p.missingKeys);
  check("a `:r1` expects only its onlyKeys", eq(parseQuickReply(raw, { ...input, onlyKeys: ["f2", "S1"] } as QuickTaskInput).missingKeys, ["F2"]));
  check("no usable block → not ok (the executor's format reminder)", !parseQuickReply("Ich kann das nicht.", input).ok && !parseQuickReply("", input).ok);
  // P8b: KEY_ALT — the key in the request language when the material's differs
  const alt = parseQuickReply([
    "===CUE_START===", "FOR: F1", "FORM: reverse", "TEXT: Wie heißt die Streuung der Stichprobenverteilung des Mittelwerts?", "ALT: SE", "- **KEY_ALT:** „Standardfehler“", "===CUE_END===",
    "===CUE_START===", "FOR: F2", "FORM: reverse", "TEXT: Welches Lagemaß ist robust?", "ALT: -", "KEY_ALT: -", "===CUE_END===",
    "===CUE_START===", "FOR: F3", "FORM: reverse", "TEXT: Wie hoch ist Cronbachs Alpha der Skala?", "ALT: -", "===CUE_END===",
    "===CUE_START===", "FOR: S1", "FORM: set", "TEXT: Nenne die vier Skalenniveaus in der richtigen Reihenfolge.", "KEY_ALT: Skalenniveau ; Messniveau", "===CUE_END===",
  ].join("\n"), input);
  check("KEY_ALT: decorated and quoted it reads as one term, never as ALT (a label of its own); „-“ and a reply without the field read as none; a set cue's list is one name per member",
    alt.ok && alt.value.cues[0].keyAlt === "Standardfehler" && eq(alt.value.cues[0].alt, ["SE"]) && alt.value.cues[1].keyAlt === null && alt.value.cues[2].keyAlt === null
    && alt.value.cues[3].keyAlt === "Skalenniveau" && eq(alt.value.cues[3].keyAlts, ["Skalenniveau", "Messniveau"]) && alt.value.cues[0].keyAlts === undefined && eq(alt.missingKeys, ["U1", "U2"]), alt.value.cues);

  const closed: ClosedTaskInput = { targets: [{ factId: "F-var", format: "sc", candidateIds: [], basisAllowed: null }, { factId: "F-md", format: "statement", candidateIds: [], basisAllowed: null }, { factId: "F-sd", format: "sc", candidateIds: [], basisAllowed: null }] };
  const cr = parseClosedReply([
    "===ITEM_START===", "TARGET: C1", "FORMAT: sc", "STEM: Wie heißt die mittlere quadrierte Abweichung?", "KEY: Varianz", "DISTRACTOR_1: k1 | Kovarianz", "WHY_1: Die Kovarianz … [F2]",
    "- **DISTRACTOR_2:** K2 | „Spannweite“", "WHY_2: Die Spannweite … [F3]", "DISTRACTOR_3: ohne Kandidat", "===ITEM_END===",
    "===ITEM_START===", "TARGET: C2", "FORMAT: statement", "BASIS: k3", "STATEMENT: Der Median ist robust gegenüber Ausreißern.", "CORRECTION: … [F4]", "===ITEM_END===",
    "===ITEM_START===", "TARGET: C3", "FORMAT: sc", "STEM: Welches Maß?", "DISTRACTOR_1: K4 | Varianz", "===ITEM_END===",
  ].join("\n"), closed);
  check("closed: sc with its distractors by candidate (a line without „|“ dropped), a statement with its BASIS; an sc without KEY is incomplete",
    cr.ok && eq(cr.value.items.map((i) => i.key), ["C1", "C2"]) && eq(cr.value.items[0].distractors.map((d) => [d.candidate, d.text]), [["K1", "Kovarianz"], ["K2", "Spannweite"]])
    && cr.value.items[1].format === "statement" && cr.value.items[1].basis === "K3" && eq(cr.missingKeys, ["C3"]) && cr.warnings.some((w) => w.includes("C3")), cr.value.items);

  const cand = parseCheckReply("===RESULT_START===\nITEM: Q1\nFITS: N2, n7\nWHY: …\n===RESULT_END===\n===RESULT_START===\nITEM: Q2\nFITS: -\nWHY: keiner\n===RESULT_END===",
    { mode: "candidates", itemIds: ["a", "b", "c"], purpose: "draft" });
  check("candidates: FITS as ids, „-“ as none; Q3 missing", eq(cand.value.results.map((r) => r.fits), [["N2", "N7"], []]) && eq(cand.missingKeys, ["Q3"]));
  const solve = parseCheckReply([
    "===RESULT_START===", "ITEM: Q1", "ANSWER: Die Varianz.", "VERDICT: -", "USES: F1, f3", "OPERATION: Recall (Abruf)", "LEAK: no", "COMPOUND: nein", "OFF_CONTEXT: no", "AMBIGUOUS: yes — auch die Kovarianz passt", "===RESULT_END===",
    "===RESULT_START===", "ITEM: Q2", "ANSWER: stimmt nicht", "VERDICT: falsch", "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "===RESULT_END===",
    "===RESULT_START===", "ITEM: Q3", "ANSWER: Fall B.", "VERDICT: -", "USES: -", "OPERATION: Abgrenzung", "LEAK: no", "COMPOUND: no", "OFF_CONTEXT: no", "AMBIGUOUS: no", "===RESULT_END===",
  ].join("\n"), { mode: "solve", itemIds: ["a", "b", "c"], purpose: "draft" });
  const s1 = solve.value.results[0];
  check("solve: flags no/yes with their note (German yes/no too), USES, OPERATION's first word; a result missing a flag is incomplete",
    s1.uses.join() === "F1,F3" && s1.operation === "recall" && s1.leak?.yes === false && s1.compound?.yes === false && s1.ambiguous?.yes === true
    && s1.ambiguous.note === "auch die Kovarianz passt" && s1.verdict === null && eq(solve.missingKeys, ["Q2"]), s1);
  check("solve: an operation named by its German label reads as its id („Abgrenzung“ → differentiation)", solve.value.results[1]?.operation === "differentiation", solve.value.results[1]);
  const opt = parseCheckReply("===RESULT_START===\nITEM: Q1\nA: true — so steht es [F1]\nB: falsch — nein\nC: unclear — Konvention\n===RESULT_END===\n===RESULT_START===\nITEM: Q2\nA: vielleicht\n===RESULT_END===",
    { mode: "options", lens: "context", itemIds: ["a", "b"], purpose: "draft" });
  check("options: each letter's judgement and reason (German words mapped); a result judging fewer than two options is incomplete",
    eq(Object.fromEntries(Object.entries(opt.value.results[0].options).map(([l, o]) => [l, o.judgement])), { A: "true", B: "false", C: "unclear" })
    && opt.value.results[0].options.A.reason === "so steht es [F1]" && eq(opt.missingKeys, ["Q2"]));
}

console.log("follow-ups of a partial or failed call");
{
  const quick = taskOf("qa:F-sd-F-md", "author_quick", { lectureId: "L1", factIds: ["F-sd", "F-gone", "F-md"], setIds: [], studyIds: [], coreIds: ["C-sd"] } as QuickTaskInput);
  // F2 (a fact gone at compose) was never shown: it is not in the keyMap, so it is never re-asked.
  const shown = { L1: "L1", F1: "F-sd", F3: "F-md", U1: "C-sd" };
  const r1 = reaskTask({ ...quick, tier: "flash" }, shown, new Set(["F1"]));
  check("re-ask: `<key>:r1` with onlyKeys = the shown keys left unanswered (never L1, never an unshown key), same role, tier, group, class and priority",
    r1?.key === "qa:F-sd-F-md:r1" && eq((r1.input as { onlyKeys?: string[] }).onlyKeys, ["F3", "U1"]) && r1.role === "author_quick" && r1.tier === "flash"
    && r1.groupKey === "quick" && r1.priorityClass === 1 && r1.priority === 80 && eq((r1.input as unknown as QuickTaskInput).factIds, ["F-sd", "F-gone", "F-md"]), r1);
  check("…nothing left out → no re-ask; an `:r1` is never re-asked (no `:r2`)", reaskTask(quick, shown, new Set(["F1", "F3", "U1"])) === null
    && reaskTask({ ...quick, key: "qa:F-sd-F-md:r1", input: { ...quick.input, onlyKeys: ["F3"] } }, shown, new Set()) === null);
  check("…a closed call re-asks its TARGET keys only (never K or F), a check its Q keys only (never N, F, option letters or key lines)",
    eq((reaskTask(taskOf("cl:x", "author_closed", { targets: [] }), { C1: "F-var", C2: "F-md", K1: "k", F1: "F-var" }, new Set(["C1"]))?.input as { onlyKeys?: string[] }).onlyKeys, ["C2"])
    && eq((reaskTask(taskOf("chk:x", "item_check", { mode: "options", itemIds: [], purpose: "draft" }), { Q1: "a", Q2: "b", "Q1:A": "0", N1: "t", F1: "f", "key:F-sd": "N1" }, new Set(["Q2"]))?.input as { onlyKeys?: string[] }).onlyKeys, ["Q1"]));
  const pro = proRerunTask(quick);
  check("pro re-run: `<key>:pro` on tier pro with the same input", pro?.key === "qa:F-sd-F-md:pro" && pro.tier === "pro" && eq(pro.input, quick.input) && pro.groupKey === "quick");
  const r1pro = proRerunTask({ ...quick, key: "qa:F-sd-F-md:r1", input: { ...quick.input, onlyKeys: ["F3"] } });
  check("…a failed `:r1` becomes `<base>:pro:r1`: still an `:r1`, so its onlyKeys hold and it is never narrowed again",
    r1pro?.key === "qa:F-sd-F-md:pro:r1" && eq((r1pro.input as { onlyKeys?: string[] }).onlyKeys, ["F3"]) && reaskTask(r1pro, shown, new Set()) === null);
  check("…never twice: a pro task, a `:pro` or a `:pro:r1` gets none", proRerunTask({ ...quick, tier: "pro" }) === null && proRerunTask({ ...quick, key: "qa:x:pro" }) === null
    && proRerunTask({ ...quick, key: "qa:x:pro:r1" }) === null);
  check("the IOs never narrow (the reducers re-ask from the keyMap)", !io.quick.narrow && !io.closed.narrow && !io.check.narrow);
}

// §2 composers
async function composers() {
  console.log("composers over fake reads");
  check("the three pairs are assembled (quiz-prompts.ts) and compose in both languages",
    (QUIZ_PROMPTS_DE as Record<string, string>).concept_quick_author === CONCEPT_QUICK_AUTHOR.de && (QUIZ_PROMPTS_EN as Record<string, string>).concept_item_check === CONCEPT_ITEM_CHECK.en
    && (QUIZ_PROMPTS_DE as Record<string, string>).concept_closed_author === CONCEPT_CLOSED_AUTHOR.de);
  check("roles compose their pair + concept_language", eq(ROLE_STATIC.author_quick.promptKeys, ["concept_quick_author", "concept_language"])
    && eq(ROLE_STATIC.item_check.promptKeys, ["concept_item_check", "concept_language"]) && eq(ROLE_STATIC.author_closed.promptKeys, ["concept_closed_author", "concept_language"]));

  check("forms per fact: both for a subject key with a statement; reverse only for a short value key; forward only for a value key too long to type; unsuitable out; a redo only its forms",
    eq(cueFormsFor(SD), ["reverse", "forward"]) && eq(cueFormsFor(ALPHA), ["reverse"]) && eq(cueFormsFor(LONG), ["forward"])
    && eq(cueFormsFor({ ...SD, unsuitable: ["reverse"] }), ["forward"]) && eq(cueFormsFor(SD, ["forward"]), ["forward"]) && eq(cueFormsFor({ ...SD, value: "-", relation: "" }), ["reverse"]));

  const qInput: QuickTaskInput = { lectureId: "L1", factIds: ["F-sd", "F-risky", "F-alpha", "F-gone", "F-long"], setIds: ["S-sk", "S-part", "S-thin"], studyIds: ["C-ans"], coreIds: ["C-sd"],
    redo: [{ ref: "F-alpha", form: "reverse", text: "Wie hoch ist Alpha (.91)?", reason: "answer_in_cue: 91" }] };
  const q = await io.quick.compose(ctxOf(), taskOf("qa:F-sd-C-sd", "author_quick", qInput));
  const [lecture, body] = texts(q);
  const sys = q.request.config.systemInstruction;
  check("system = concept_quick_author + concept_language, {LANGUAGE} filled", sys.startsWith(CONCEPT_QUICK_AUTHOR.de.slice(0, 40)) && sys.includes("Deutsch") && !/\{[A-Z_]+\}/.test(sys));
  check("LECTURE block first; every FACT/SET/STUDY/CORE block behind ONE data line (label „concepts“)",
    lecture.startsWith("===LECTURE_START===\nLECTURE: L1\nTITLE: VL 3 Streuung") && body.startsWith(`${dataLineDe("concepts")}\n===FACT_START===`));
  // [P9f, call 3] F-sd is the Kern C-sd's only core fact and the call asks C-sd's core: the core block asks it, no FACT block.
  check("keyMap: F by input position (a gone or untaught fact keeps its number, no entry), S, U; L1 — [P9f call 3] no F1: the Kern's only core fact rides in its core",
    eq(q.keyMap, { L1: "L1", F3: "F-alpha", F5: "F-long", S1: "S-sk", S2: "S-part", U1: "C-ans", U2: "C-sd" }) && !body.includes("FACT: F1\n"), q.keyMap);
  const plain = texts(await io.quick.compose(ctxOf(), taskOf("qa:F-sd-F-long", "author_quick", { ...qInput, coreIds: [] })))[1];
  check("FORMS as code asks them; a redo asks only its form and shows REJECTED with its reason",
    plain.includes("FACT: F1\n") && /FACT: F1[\s\S]*?FORMS: reverse, forward/.test(plain) && /FACT: F3[\s\S]*?FORMS: reverse\n[\s\S]*?REJECTED: - reverse: Wie hoch ist Alpha \(\.91\)\? — answer_in_cue: 91/.test(body)
    && /FACT: F5[\s\S]*?FORMS: forward/.test(body));
  check("a FACT block carries the tuple, KEY_SLOT, the anchor with its page and the partners",
    /FACT: F1\nCONCEPT: Standardabweichung\nTYPE: definition\nTIER: T1\nSUBJECT: Standardabweichung\nRELATION: ist\nVALUE: die Wurzel aus der Varianz\nQUALIFIER: -\nKEY_SLOT: subject/.test(plain)
    && plain.includes("ANCHOR: „Die Standardabweichung (SD) ist die Wurzel aus der Varianz.“ (S. 3)") && plain.includes("PARTNERS: - Varianz — die Standardabweichung ist die Wurzel der Varianz"));
  check("a complete list states its count, a partial one „-“; a list with < 2 taught members is not asked; members never as a prompt field of the cue",
    /SET: S1\nTITLE: Skalenniveaus\nORDERED: yes\nCOUNT: 4\nMEMBERS: Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala/.test(body) && /SET: S2[\s\S]*?COUNT: -/.test(body) && !body.includes("SET: S3"));
  const built = await io.quick.compose(ctxOf(), taskOf("qa:built", "author_quick", { lectureId: "L1", factIds: [], setIds: ["S-built"], studyIds: [], coreIds: [] } as QuickTaskInput));
  check("P8b: a list whose member TYPEs key their VALUE (empty or the feature) lists the members by their SUBJECT — never empty, never the feature",
    /SET: S1\nTITLE: Skalenniveaus\nORDERED: yes\nCOUNT: 4\nMEMBERS: Nominalskala ; Ordinalskala ; Intervallskala ; Verhältnisskala\n/.test(texts(built)[1]) && !texts(built)[1].includes("Rangordnung"), texts(built)[1]);
  check("a study brief lists only its VERIFIED design and result facts; a Kern core its core facts (P9d Should 6: and what its cue names, ASKS)",
    /STUDY: U1\nNAME: Anscombe \(1973\)\nFACTS:\n- \[design\] Anscombe konstruierte vier Datensätze mit gleichen Kennwerten \(S\. 8\)\n- \[result\]/.test(body) && !body.includes("berechnete")
    && /CORE: U2\nCONCEPT: Standardabweichung\nKIND: Definition\nASKS: Definition\nFACTS: - \[definition\] Standardabweichung ist die Wurzel aus der Varianz/.test(body), body);
  check("no ANSWER leaks into the author call beyond its facts: no ACCEPT list, no lexicon", !body.includes("SD ;") && !body.includes("Standardfehler"));

  const r1 = await io.quick.compose(ctxOf({ onlyKeys: ["F3", "U2"] }), taskOf("qa:F-sd-C-sd:r1", "author_quick", qInput));
  check("a `:r1` shows only its keys under their first numbers, the reminder last", eq(r1.keyMap, { L1: "L1", F3: "F-alpha", U2: "C-sd" })
    && !texts(r1)[1].includes("FACT: F1") && texts(r1).at(-1)?.startsWith("FORMAT:") === true && texts(r1).at(-1)?.includes("F3, U2") === true);
  check("nothing left to ask → compose refuses (never an empty call)", await throwsAsync(() => io.quick.compose(ctxOf(), taskOf("qa:x", "author_quick", { lectureId: "L1", factIds: ["F-risky"], setIds: ["S-thin"], studyIds: [], coreIds: [] }))));
  const en = await io.quick.compose(ctxOf({ language: "english" }), taskOf("qa:en", "author_quick", { lectureId: "L1", factIds: ["F-sd"], setIds: [], studyIds: [], coreIds: [] }));
  check("English: the EN halves, pages as „p.“", en.request.config.systemInstruction.startsWith(CONCEPT_QUICK_AUTHOR.en.slice(0, 40)) && texts(en)[1].includes("(p. 3)"));

  // closed
  const cInput: ClosedTaskInput = { targets: [
    { factId: "F-var", format: "sc", candidateIds: [K_COV.id, K_RANGE.id], basisAllowed: null },
    { factId: "F-md", format: "statement", candidateIds: [K_MD_DROP.id], basisAllowed: { true: false, candidateIds: [K_MD_DROP.id] } },
    { factId: "F-sd", format: "sc", candidateIds: ["F-sd:sibling_value:0"], basisAllowed: null },
  ] };
  const cl = await io.closed.compose(ctxOf(), taskOf("cl:F-var-F-sd", "author_closed", cInput));
  const cBody = texts(cl)[0];
  check("closed: TARGET blocks behind the data line; a single choice left with < 2 candidates is skipped (K-R10)",
    cBody.startsWith(`${dataLineDe("concepts")}\n===TARGET_START===\nTARGET: C1\nFORMAT: sc\nFACT: F1\n`) && cBody.includes("TARGET: C2") && !cBody.includes("TARGET: C3"), cBody);
  check("CANDIDATES: code's candidates with kind, value, the facts they come from and what those say; keyMap K → candidate id, F → fact",
    /CANDIDATES:\n- K1 sibling_value: Kovarianz \[F2\] — Kovarianz ist das gemeinsame Streuen zweier Variablen\n- K2 sibling_value: Spannweite \[F3\]/.test(cBody)
    && cl.keyMap?.K1 === K_COV.id && cl.keyMap?.K2 === K_RANGE.id && cl.keyMap?.C1 === "F-var" && cl.keyMap?.F1 === "F-var" && cl.keyMap?.F2 === "F-cov", cl.keyMap);
  const noBasis = await io.closed.compose(ctxOf(), taskOf("cl:nb", "author_closed", { targets: [...cInput.targets, { factId: "F-md", format: "statement", candidateIds: [], basisAllowed: { true: false, candidateIds: ["F-md:gone:0"] } }] }));
  check("a statement left without an allowed basis is skipped like a thin single choice", !texts(noBasis)[0].includes("TARGET: C4") && texts(noBasis)[0].includes("TARGET: C2"));
  check("BASIS_ALLOWED: sc none; a statement its allowed bases (true only when allowed); LAST_STEMS listed",
    /FORMAT: sc[\s\S]*?BASIS_ALLOWED: -/.test(cBody) && /TARGET: C2[\s\S]*?BASIS_ALLOWED: K3\n/.test(cBody) && cBody.includes("LAST_STEMS: - Welches Maß quadriert die Abweichungen?"), cBody);

  // item check
  const cc = await io.check.compose(ctxOf(), taskOf("chk:qa:candidates:0", "item_check", { mode: "candidates", itemIds: ["I-sd"], purpose: "draft" } as ItemCheckTaskInput));
  const [mode, candBlock, checkBlock] = texts(cc);
  check("candidates: the MODE line first; the list behind the candidates data line; the CUE plain", mode === "MODE: candidates"
    && candBlock.startsWith(`${dataLineDe("candidates")}\n===CANDIDATES_START===`) && checkBlock === "===CHECK_START===\nITEM: Q1\nCUE: Welches Streuungsmaß ist die Quadratwurzel der Varianz?\n===CHECK_END===");
  const lines = candBlock.split("\n").filter((l) => /^N\d+:/.test(l));
  check("the key and its own names are ONE line (concept, fact key, SD), other terms of its slot type too; persons out; no ACCEPT list shown",
    lines.filter((l) => /: Standardabweichung —/.test(l)).length === 1 && lines.some((l) => l.includes("Varianz —")) && lines.some((l) => l.includes("Standardfehler —"))
    && !lines.some((l) => l.includes("Pearson")) && !candBlock.includes("SD"), lines);
  check("a line a concept owns reads the concept's definition — the key's line too, never the fact its cue was written from",
    lines.some((l) => l.endsWith(": Standardabweichung — Standardabweichung (Definition)")) && lines.some((l) => l.endsWith(": Varianz — Varianz (Definition)")), lines);
  const keyN = cc.keyMap?.["key:F-sd"];
  check("keyMap: Q → item, N → term, key:<owner> → its line", cc.keyMap?.Q1 === "I-sd" && !!keyN && lines.some((l) => l.startsWith(`${keyN}: Standardabweichung`)) && keyLineOf(cc.keyMap ?? {}, "F-sd") === keyN);
  const again = await io.check.compose(ctxOf(), taskOf("chk:qa:candidates:0", "item_check", { mode: "candidates", itemIds: ["I-sd"], purpose: "draft" } as ItemCheckTaskInput));
  check("the list order is seeded (the same task composes the same list)", eq(texts(again), texts(cc)));
  const eqv = await io.check.compose(ctxOf(), taskOf("chk:eq:A-1", "item_check", { mode: "candidates", itemIds: ["I-sd"], purpose: "equivalence", attemptId: "A-1" } as ItemCheckTaskInput));
  check("equivalence: his string as TERM, behind the answer data line", texts(eqv)[2] === `${dataLineDe("answer")}\n===CHECK_START===\nITEM: Q1\nTERM: Standard-Abweichung\n===CHECK_END===`);
  check("equivalence without his string → compose refuses", await throwsAsync(() => io.check.compose(ctxOf(), taskOf("chk:eq:A-2", "item_check", { mode: "candidates", itemIds: ["I-sd"], purpose: "equivalence", attemptId: "A-2" } as ItemCheckTaskInput))));

  const sv = await io.check.compose(ctxOf(), taskOf("chk:solve", "item_check", { mode: "solve", itemIds: ["I-st", "I-chain"], purpose: "draft" } as ItemCheckTaskInput));
  const [, ctxBlock, svChecks] = texts(sv);
  check("solve: CONTEXT facts with ids and pages behind the data line (after the UNIT lines, P9d); a statement under STATEMENT (TEXT -), a chain's steps numbered, DEPTH and FORM",
    ctxBlock.startsWith(`${dataLineDe("concepts")}\n===CONTEXT_START===\nU1: Thema „`) && ctxBlock.includes("\nF1: ") && ctxBlock.includes("[S. 4]") && svChecks.includes("FAMILY: statement\nDEPTH: -\nFORM: -\nTEXT: -\nSTATEMENT: Der Median ist robust gegenüber Ausreißern.")
    && svChecks.includes("DEPTH: 3\nFORM: chain\nTEXT:\n1. Welche Frage stellte Anscombe mit seinen Datensätzen?\n2. Was zeigen die Streudiagramme?"), svChecks);
  const listItem = stored("I-list", "set_recall", { family: "set_recall", ordered: true, members: [] }, { conceptId: "C-sk", text: "Nenne die vier Skalenniveaus in der richtigen Reihenfolge.",
    targets: targetsOf({ facts: ["F-b-nom", "F-b-ord", "F-b-int", "F-b-rat"], sets: ["S-built"], primary: { kind: "set", id: "S-built" } }) });
  const listIO = itemsIO({ ...reads, items: async (_u, ids) => [listItem].filter((i) => ids.includes(i.id)) });
  const listCtx = texts(await listIO.check.compose(ctxOf(), taskOf("chk:list", "item_check", { mode: "solve", itemIds: ["I-list"], purpose: "draft" } as ItemCheckTaskInput)))[1];
  check("P8b: the CONTEXT shows a list member with its list and position, as the student reads it (without the list's name a list cue is off the context); another fact as before",
    listCtx.includes("F1: Skalenniveaus · 1. Nominalskala [S. 7]") && listCtx.includes("F2: Skalenniveaus · 2. Ordinalskala — Rangordnung ohne gleiche Abstände [S. 7]")
    && ctxBlock.includes("F1: Median ist weitgehend robust gegenüber Ausreißern [S. 4]"), [listCtx, ctxBlock]);
  check("the check never sees a key, a correction or an element: no mutation, no verdict in the call", !svChecks.includes("qualifier_drop") && !svChecks.includes("VERDICT") && !texts(sv).join().includes("correction"));
  const sysCheck = sv.request.config.systemInstruction;
  check("{OPERATIONS} = the COGNITIVE_OPS ids", sysCheck.includes(COGNITIVE_OPS.join(", ")) && !/\{[A-Z_]+\}/.test(sysCheck));

  const ctxLens = await io.check.compose(ctxOf(), taskOf("chk:opt:context", "item_check", { mode: "options", lens: "context", itemIds: ["I-sc"], purpose: "draft" } as ItemCheckTaskInput));
  const worldLens = await io.check.compose(ctxOf(), taskOf("chk:opt:world", "item_check", { mode: "options", lens: "world", itemIds: ["I-sc"], purpose: "draft" } as ItemCheckTaskInput));
  check("options: the LENS line; the context lens shows the facts of every option, the world lens no CONTEXT", texts(ctxLens)[0] === "MODE: options\nLENS: context"
    && texts(ctxLens)[1].includes("Kovarianz ist das gemeinsame") && texts(worldLens)[0] === "MODE: options\nLENS: world" && !texts(worldLens).join().includes("CONTEXT"));
  const letters = optionLetters("I-sc", 3);
  check("option letters are seeded per item (the same in both lenses) and map back through the keyMap",
    eq(letters, optionLetters("I-sc", 3)) && letters.every(([l, i]) => ctxLens.keyMap?.[`Q1:${l}`] === String(i) && worldLens.keyMap?.[`Q1:${l}`] === String(i))
    && eq(letters.map(([, i]) => i).sort(), [0, 1, 2]));
  const keyFirst = Array.from({ length: 12 }, (_, n) => optionLetters(`item-${n}`, 4).find(([, i]) => i === 0)?.[0]);
  check("the key (option 0) is not always A", new Set(keyFirst).size > 1, keyFirst);
}

async function main() {
  await composers();
  finish("test-team-items-io.ts");
}
main().catch((err) => { console.error(err); process.exit(1); });
