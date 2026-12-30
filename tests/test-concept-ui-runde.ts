// @suite conceptui
// Konzept-Lernen team engine — the Runde on screen, answering side (book §6.4, §6.5; P10 slot 10D1): ConceptRunde's root, header,
// chips and phases, the quick renderers, the deep sheet and chain, the confidence group, the rail and the action bar, rendered with
// react-dom/server from RundeState fixtures built through runde-state › rundeReducer; plus text pins on the six component files.
// Pure, statistics fixtures. Pins: src/components/concepts/ConceptRunde.tsx › ConceptRunde ↔ src/lib/concepts/runde-state.ts › rundeReducer.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptConfidence, GuessChip } from "../src/components/concepts/ConceptConfidence";
import { ConceptQuickItem } from "../src/components/concepts/ConceptQuickItem";
import { ConceptRunde } from "../src/components/concepts/ConceptRunde";
import type { ConceptDeskBundle } from "../src/hooks/useConceptDesk";
import { INITIAL_RUNDE_STATE, rundeReducer, type RundeControls, type RundeDraft, type RundeEvent, type RundeState } from "../src/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, RundeView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
/** The visible text: tags out, entities decoded, whitespace collapsed. */
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const count = (hay: string, needle: string) => hay.split(needle).length - 1;
/** React 19's server markup keeps some attribute names camelCased (readOnly, maxLength, enterKeyHint); HTML reads them case-blind. */
const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node).replace(/ ([A-Za-z][A-Za-z-]*)=/g, (_, n: string) => ` ${n.toLowerCase()}=`);
/** The opening tags of `tag` that carry `attr` (e.g. `role="radio"`). */
const tagsWith = (html: string, tag: string, attr: string) => (html.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? []).filter((t) => t.includes(attr));

// §0 fixtures — module M5 Statistik II
const NOW = "2026-11-10T09:00:00.000Z";
const noop = () => {};
const item = (id: string, o: Partial<RundeItemView>): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag",
  moduleCode: "M5", moduleName: "Statistik II", headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "",
  intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const RC = item("rc", { text: "Wie heißt die mittlere quadratische Abweichung vom Mittelwert?", headerLecture: "VL 2 · Streuungsmaße", intake: true, criterion: { need: 2, have: 0 }, examFormat: true, refresh: true });
const FC = item("fc", { family: "forward_cue", answerMode: "sentence", gradedBy: "flash", text: "Was beschreibt die Standardabweichung?" });
const SET = item("set", { family: "set_recall", answerMode: "lines", text: "Nenne die Lagemaße aus der Vorlesung.", set: { ordered: false, showSize: true, size: 5 } });
const SEQ = item("seq", { family: "set_recall", answerMode: "lines", text: "Nenne die Schritte eines Hypothesentests in ihrer Reihenfolge.", set: { ordered: true, showSize: false, size: 4 } });
const SC = item("sc", { family: "single_choice", answerMode: "choice", text: "Welches Lagemaß ist robust gegen Ausreißer?",
  options: [{ key: "A", text: "Mittelwert" }, { key: "B", text: "Median" }, { key: "C", text: "Spannweite" }, { key: "D", text: "Varianz" }] });
const ST = item("st", { family: "statement", answerMode: "verdict", gradedBy: "flash", text: "Der Median ist stets größer als der Mittelwert.", statement: "Der Median ist stets größer als der Mittelwert." });
const DP = item("dp", { family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", headerLecture: "", headerConcept: "Standardabweichung", depth: 1,
  text: "Erkläre, warum die Standardabweichung dieselbe Einheit wie die Daten hat." });
const CH = item("ch", { family: "chain", answerMode: "chain", gradedBy: "pro", confidenceMode: "three", headerLecture: "",
  text: "Eine Studie vergleicht zwei Lehrmethoden anhand der Klausurpunkte von 40 Studierenden.", chain: { stepCount: 3, step: { key: "s1", prompt: "Formuliere Null- und Alternativhypothese." } } });
const PR = item("pr", { family: "procedure", answerMode: "numeric", confidenceMode: "none", headerLecture: "", text: "Berechne den Mittelwert von 2, 4 und 9.",
  procedure: { stage: "faded", steps: [{ id: "s1", text: "Summe der Werte", shown: "Σx = 15", blank: false }, { id: "s2", text: "Durch n teilen", shown: null, blank: true }],
    fields: [{ key: "s2.1", label: "x̄", unit: null, step: 2 }], table: null, selfExplain: null } });

const runde = (items: RundeItemView[], o: Partial<RundeView> = {}): RundeView => ({
  id: "r1", key: "M5|2026-11-10|1", mode: "study", moduleCode: "M5", moduleName: "Statistik II", serverNow: NOW, startedAt: NOW, endsAt: null, predicted: null,
  items, queue: items.map((i) => i.id), attempts: [], pending: 0, gradingDelayed: false, summary: null, mockResult: null, ...o,
});
const run = (s: RundeState, ...events: RundeEvent[]) => events.reduce(rundeReducer, s);
const start = (r: RundeView, ...events: RundeEvent[]) => run(INITIAL_RUNDE_STATE, { type: "load" }, { type: "loaded", runde: r }, ...events);
const att = (id: string, itemId: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId, rundeId: "r1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false, countsAs: "correct",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "reverse_cue", concept: null }, gradedAt: null, seen: false, ...o,
});
const answered = (attempt: AttemptView, queue: string[]): RundeEvent => ({ type: "answered", res: { attempt, queue, appended: [] } });

const controls = (confirmImage: RundeControls["confirmImage"] = null): RundeControls => ({
  override: noop, regrade: noop, appeal: noop, report: noop, openTrust: noop, closeTrust: noop, start: noop, resume: noop, submit: noop, study: noop,
  next: noop, pause: noop, end: async () => {}, armDontKnow: noop, disarm: noop, goto: noop, openResult: noop, setDraft: noop, confirmImage,
});
const sheet = (answers: Record<string, string> = {}) => ({
  individualAnswers: answers, setIndividualAnswers: noop, answerSketches: {}, setAnswerSketches: noop, openScribbles: {}, setOpenScribbles: noop,
  insertIntoAnswer: noop, scribbleEnabled: false,
  interactive: { active: false, currentIndex: -1, paused: false, phase: "idle" }, symbolCategories: [], symbolCategory: null, chooseSymbolCategory: noop,
  symbolBarDefaultOpen: false, symbolBarOpenByTask: {}, setSymbolOpenForTask: noop, chemRecents: [], chemEnabled: false, blockAnswerPaste: noop,
  answerElsRef: { current: {} }, lastAnswerTaskRef: { current: null }, revertGuardRef: { current: null }, lastChemFixRef: { current: null }, rememberFormula: noop,
}) as unknown as ConceptDeskBundle["sheet"];
interface Opts { drafts?: Record<string, RundeDraft>; answers?: Record<string, string>; language?: string; openResultId?: string | null; confirmImage?: RundeControls["confirmImage"] }
const render = (state: RundeState, o: Opts = {}) => html(createElement(ConceptRunde, {
  state, controls: controls(o.confirmImage ?? null), drafts: o.drafts ?? {}, sheet: sheet(o.answers), language: o.language ?? "german", openResultId: o.openResultId ?? null,
}));

// §1 root, header, chips
console.log("root, header and chips");
const sRc = start(runde([RC, FC, SET]));
const hRc = render(sRc);
const root = hRc.match(/^<section\b[^>]*>/)?.[0] ?? "";
check("the root is <section role=\"region\" aria-label=\"Runde M5\" tabindex=\"-1\" class=\"outline-none\">",
  root.includes('role="region"') && root.includes('aria-label="Runde M5"') && root.includes('tabindex="-1"') && root.includes('class="outline-none"'), root);
check("header: „Pause“ (aria „Runde pausieren“) · M5 · family · headerLecture; „1 von 3“",
  hRc.includes('aria-label="Runde pausieren"') && textOf(hRc).includes("Pause M5 · Kurzfrage · VL 2 · Streuungsmaße 1 von 3"), textOf(hRc).slice(0, 120));
check("chips: Neu · noch 2× richtig · Klausurformat · Auffrischung, and „Erst ansehen“ for an intake item",
  ["Neu", "noch 2× richtig", "Klausurformat", "Auffrischung", "Erst ansehen"].every((c) => textOf(hRc).includes(c)));
const hRcEn = render(sRc, { language: "english" });
check("English: aria „Round M5“, „1 of 3“, New · 2 more correct · Exam format · Refresh · Look first",
  hRcEn.includes('aria-label="Round M5"') && ["1 of 3", "New", "2 more correct", "Exam format", "Refresh", "Look first"].every((c) => textOf(hRcEn).includes(c)));
const hFc = render(start(runde([FC, RC])));
check("counter-case: an item without intake, criterion, exam format or refresh shows none of those chips and no „Erst ansehen“",
  !["Neu", "richtig", "Klausurformat", "Auffrischung", "Erst ansehen"].some((c) => textOf(hFc).includes(c)));
const hDp = render(start(runde([DP])));
check("a deep item of depth 1 reads „Erklären“ and names its concept (headerConcept) in the header",
  textOf(hDp).includes("M5 · Erklären · Standardabweichung"), textOf(hDp).slice(0, 80));
const RL = item("rl", { family: "statement", answerMode: "verdict", labelKey: "relearn", text: "Die Varianz ist nie negativ.", statement: "Die Varianz ist nie negativ." });
const hRl = render(start(runde([RL])));
check("a relearn twin reads „Wiederholung“ in the header, and no chip repeats it", textOf(hRl).includes("M5 · Wiederholung") && count(textOf(hRl), "Wiederholung") === 1);
check("idle renders nothing", render(INITIAL_RUNDE_STATE) === "");

// §2 quick renderers
console.log("quick renderers");
const lineInput = (render(sRc, { drafts: { rc: { text: "Varianz" } } }).match(/<input\b[^>]*>/g) ?? [])[0] ?? "";
check("line: one input with enterkeyhint=send, autocapitalize/autocorrect/autocomplete off, spellcheck=false, „Deine Antwort“, the draft as its value",
  ['type="text"', 'enterkeyhint="send"', 'autocapitalize="off"', 'autocorrect="off"', 'spellcheck="false"', 'autocomplete="off"', 'placeholder="Deine Antwort"', 'value="Varianz"']
    .every((a) => lineInput.includes(a)), lineInput);
check("line: not readOnly while answering", !lineInput.includes("readonly"));
check("line: the „geraten“ chip under guess_flag (aria-pressed, Alt+G)", hRc.includes('aria-keyshortcuts="Alt+G"') && hRc.includes('aria-pressed="false"') && textOf(hRc).includes("geraten"));
const hFc2 = render(start(runde([FC])), { drafts: { fc: { text: "Wie weit die Werte um den Mittelwert streuen." } } });
const fcArea = (hFc2.match(/<textarea\b[^>]*>/g) ?? [])[0] ?? "";
check("sentence: a 2-row textarea, maxlength 400, „Ein Satz.“", fcArea.includes('rows="2"') && fcArea.includes('maxlength="400"') && fcArea.includes('placeholder="Ein Satz."'), fcArea);
const hSet = render(start(runde([SET])), { drafts: { set: { text: "Mittelwert\nMedian" } } });
const setArea = (hSet.match(/<textarea\b[^>]*>/g) ?? [])[0] ?? "";
check("lines unordered: „Ein Begriff pro Zeile“, the size because showSize („5 Begriffe“), no number gutter",
  setArea.includes('placeholder="Ein Begriff pro Zeile"') && textOf(hSet).includes("5 Begriffe") && !textOf(hSet).includes("1.") && !setArea.includes('wrap="off"'));
const ONE = item("one", { family: "set_recall", answerMode: "lines", text: "Nenne das Lagemaß aus der Vorlesung.", set: { ordered: false, showSize: true, size: 1 } });
check("VIS-6: a size of one reads „1 Begriff“ (EN „1 item“), never „1 Begriffe“",
  /\b1 Begriff\b(?!e)/.test(textOf(render(start(runde([ONE]))))) && /\b1 item\b(?!s)/.test(textOf(render(start(runde([ONE])), { language: "english" }))));
const hSeq = render(start(runde([SEQ])), { drafts: { seq: { text: "Hypothesen\nSignifikanzniveau\nTeststatistik" } } });
const seqArea = (hSeq.match(/<textarea\b[^>]*>/g) ?? [])[0] ?? "";
check("lines ordered: „In Reihenfolge, ein Begriff pro Zeile“, numbers hung on the typed lines (1.–3.) of a wrapping field, no size without showSize",
  seqArea.includes('placeholder="In Reihenfolge, ein Begriff pro Zeile"') && !seqArea.includes('wrap="off"') && ["1.", "2.", "3."].every((n) => textOf(hSeq).includes(n)) &&
  !textOf(hSeq).includes("4.") && !textOf(hSeq).includes("Begriffe "), textOf(hSeq).slice(0, 200));
const hSc = render(start(runde([SC])), { drafts: { sc: { choice: "B" } } });
const radios = tagsWith(hSc, "button", 'role="radio"');
check("choice: one radiogroup of four role=radio buttons keyed A–D / 1–4", count(hSc, 'role="radiogroup"') === 1 && radios.length === 4 &&
  ["1 A", "2 B", "3 C", "4 D"].every((k, i) => radios[i].includes(`aria-keyshortcuts="${k}"`)));
check("choice: the drafted letter is checked and is the one tab stop", radios.filter((r) => r.includes('aria-checked="true"')).length === 1 &&
  radios[1].includes('aria-checked="true"') && radios[1].includes('tabindex="0"') && radios.filter((r) => r.includes('tabindex="0"')).length === 1);
check("choice: nothing drafted → the first option is the tab stop, none checked", (() => {
  const r = tagsWith(render(start(runde([SC]))), "button", 'role="radio"');
  return r[0].includes('tabindex="0"') && r.every((x) => x.includes('aria-checked="false"'));
})());
const hSt = render(start(runde([ST])), { drafts: { st: { verdict: false } } });
const stRadios = tagsWith(hSt, "button", 'role="radio"');
check("statement: ‚…‘ Stimmt das?, „Stimmt“ / „Stimmt nicht“ as a radiogroup (keys 1/2), then „Begründe in einem Satz.“",
  textOf(hSt).includes("‚Der Median ist stets größer als der Mittelwert.‘") && textOf(hSt).includes("Stimmt das?") && stRadios.length === 2 &&
  textOf(hSt).includes("1 Stimmt 2 Stimmt nicht") && hSt.includes('placeholder="Begründe in einem Satz."') && stRadios[1].includes('aria-checked="true"'));
const hPr = render(start(runde([PR])), { drafts: { pr: { fields: { "s2.1": "5" } } } });
check("numeric (P14 re-pin of „until P14“): the stem, the shown step, the blank step's one number field (its draft), the working area, „Weiß ich nicht“",
  textOf(hPr).includes("Berechne den Mittelwert von 2, 4 und 9.") && textOf(hPr).includes("Schritt 1 Summe der Werte Σx = 15 Schritt 2 Durch n teilen x̄ =") &&
  (hPr.match(/<input\b[^>]*>/g) ?? []).length === 1 && /<input\b[^>]*placeholder="Zahl"[^>]*value="5"/.test(hPr) &&
  /<h3 [^>]*>Nebenrechnung<\/h3>/.test(hPr) && textOf(hPr).includes("Weiß ich nicht"));
check("stems sit in quiz-guard (copy guard)", hRc.includes('class="quiz-guard'));
const quickAlone = html(createElement(ConceptQuickItem, {
  item: RC, draft: { text: "Varianz", guessed: true }, onDraft: noop, language: "german", readOnly: true, blockPaste: noop, fieldRef: noop, reasonRef: noop,
}));
check("checking: the field is readOnly, never disabled; the guess chip keeps its state (pressed)",
  /<input\b[^>]*readonly=""/.test(quickAlone) && !/<input\b[^>]*\sdisabled=""/.test(quickAlone) && quickAlone.includes('aria-pressed="true"'));
const guessEn = html(createElement(GuessChip, { on: false, onToggle: noop, language: "english" }));
check("GuessChip: „guessed“ in English, its Tip as the description", guessEn.includes(">guessed</button>") && textOf(guessEn).includes("Mark it if you guessed — a hit then counts only a little."));

// §3 deep items and the confidence group
console.log("deep items and confidence");
const confButtons = (h: string) => tagsWith(h, "button", "data-level=");
const dpEmpty = confButtons(hDp);
check("sheet: „Abgeben — wie sicher bist du?“ with geraten · unsicher · sicher (1/2/3) in one radiogroup",
  textOf(hDp).includes("Abgeben — wie sicher bist du?") && textOf(hDp).includes("1 geraten 2 unsicher 3 sicher") && dpEmpty.length === 3 &&
  ["guess", "unsure", "sure"].every((l, i) => dpEmpty[i].includes(`data-level="${l}"`) && dpEmpty[i].includes(`aria-keyshortcuts="${i + 1}"`)));
check("sheet: without an answer every confidence button is disabled", dpEmpty.every((b) => / disabled=""/.test(b)));
const dpTyped = confButtons(render(start(runde([DP])), { answers: { dp: "Weil die Wurzel die Quadrierung aufhebt." } }));
check("sheet: with an answer they are enabled, „unsicher“ the one tab stop (⌘/Ctrl+Enter lands there)",
  dpTyped.every((b) => !/ disabled=""/.test(b)) && dpTyped[1].includes('tabindex="0"') && !dpTyped[0].includes('tabindex="0"') && !dpTyped[2].includes('tabindex="0"'));
check("sheet: QuizTaskCard inside card-surface-elevated, labelled by the header rule, „Antworte in eigenen Worten.“",
  hDp.includes('class="card-surface-elevated p-6 md:p-8 relative"') && hDp.includes('placeholder="Antworte in eigenen Worten."') && hDp.includes("Standardabweichung — Deine Antwort"));
const busy = confButtons(html(createElement(ConceptConfidence, { language: "german", disabled: false, busy: true, onPick: noop })));
check("confidence while checking: aria-disabled, never disabled", busy.every((b) => b.includes('aria-disabled="true"') && !/ disabled=""/.test(b)));
const STEP1 = att("a-ch1", "ch", { state: "pending", gradedBy: "deep", countsAs: "pending", label: { moduleCode: "M5", family: "chain", concept: null },
  next: { stepId: "s2", text: "Wähle einen geeigneten Test und begründe die Wahl.", reference: "Referenz: t-Test für unabhängige Stichproben (S. 12)" } });
const sChain = start(runde([CH, RC]), answered(STEP1, ["ch", "rc"]));
const hChain = render(sChain);
check("chain mid-way: the same item stays on screen (phase answering), „Schritt 2 von 3“", sChain.phase === "answering" && sChain.cursor === "ch" && textOf(hChain).includes("Schritt 2 von 3"));
check("chain: step 1 with its prompt, „So steht es auf den Folien:“ and its reference; then step 2's prompt and one field",
  textOf(hChain).includes("Schritt 1 Formuliere Null- und Alternativhypothese. So steht es auf den Folien: Referenz: t-Test für unabhängige Stichproben (S. 12)") &&
  textOf(hChain).includes("Wähle einen geeigneten Test und begründe die Wahl.") && count(hChain, "<textarea") === 1, textOf(hChain).slice(0, 400));
const bare = textOf(render(start(runde([CH, RC]), answered({ ...STEP1, next: { ...STEP1.next!, reference: "" } }, ["ch", "rc"]))));
check("…a step citing no fact (a legacy chain's, reference \"\"): its prompt alone, no „So steht es auf den Folien:“ over an empty line (D6)",
  bare.includes("Schritt 1 Formuliere Null- und Alternativhypothese. Schritt 2") && !bare.includes("So steht es auf den Folien") && !bare.includes("Referenz"), bare.slice(0, 300));
check("chain: confidence disabled until the step has text, enabled with it",
  confButtons(hChain).every((b) => / disabled=""/.test(b)) && confButtons(render(sChain, { answers: { ch: "Welch-Test, weil die Varianzen ungleich sind." } })).every((b) => !/ disabled=""/.test(b)));
check("chain while checking: the step field readOnly, never disabled; the confidence aria-disabled", (() => {
  const h = render(run(sChain, { type: "submit" }), { answers: { ch: "Welch-Test." } });
  const area = h.match(/<textarea\b[^>]*>/)?.[0] ?? "";
  return area.includes('readonly=""') && !/\sdisabled=""/.test(area) && confButtons(h).every((b) => b.includes('aria-disabled="true"') && !/ disabled=""/.test(b));
})());

// §3b the English variants (Appendix A)
console.log("English");
const en = (s: RundeState, o: Opts = {}) => textOf(render(s, { ...o, language: "english" }));
const enHtml = (s: RundeState) => render(s, { language: "english" });
check("line „Your answer“, sentence „One sentence.“, lists „One item per line“ / „In order, one item per line“",
  enHtml(sRc).includes('placeholder="Your answer"') && enHtml(start(runde([FC]))).includes('placeholder="One sentence."') &&
  enHtml(start(runde([SET]))).includes('placeholder="One item per line"') && enHtml(start(runde([SEQ]))).includes('placeholder="In order, one item per line"') &&
  en(start(runde([SET]))).includes("5 items"));
check("statement: 'statement' True or false? · 1 True 2 False · „Give your reason in one sentence.“",
  en(start(runde([ST]))).includes("'Der Median ist stets größer als der Mittelwert.' True or false? 1 True 2 False") &&
  enHtml(start(runde([ST]))).includes('placeholder="Give your reason in one sentence."'));
check("deep: „Submit — how sure are you?“ · guessed · unsure · sure, „Answer in your own words.“",
  en(start(runde([DP]))).includes("Submit — how sure are you? 1 guessed 2 unsure 3 sure") && enHtml(start(runde([DP]))).includes('placeholder="Answer in your own words."'));
check("chain: „Step 2 of 3“, „Here's what the slides say:“", en(sChain).includes("Step 2 of 3") && en(sChain).includes("Here's what the slides say:"));
check("the bar: Check · I don't know and no end button [owner, 2026-12-01]; the pause button „Pause round“",
  en(sRc).includes("Check I don't know") && !en(sRc).includes("Finish") && enHtml(sRc).includes('aria-label="Pause round"'));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (Runde, answering side) checks passed — part 2: tests/test-concept-ui-runde-2.ts");
