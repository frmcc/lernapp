// @suite conceptui
// Konzept-Lernen team engine — the Runde's pure client helpers (book §6.4–§6.6, §6.9, Appendix A; D14): the Runde root's key table
// (every row in order, with its counter-cases), the Enter selector it shares with the dashboard shortcut, composeAnswer/hasAnswer
// byte-equal to a190c7e's (the ladder's Bewerten and the Runde's sheets send the same text), the DE/EN label maps, the answer bodies
// the Runde route reads (concept-attempt-requests.ts › attemptRequestOf) and the poll cadence. Pure, statistics fixtures (M5
// Statistik II). The reducer table: tests/test-concept-ui.ts.
import { readFileSync } from "node:fs";
import { REQUEUE_FAMILY_KEYS, acceptPoll, answerOf, attemptBody, hasQuickAnswer, landedOf, pendingPollMs, queuePollMs } from "../src/lib/concepts/runde-state";
import { OWNS_ENTER_SELECTOR, keyAction, type KeyContext, type KeyInput } from "../src/lib/concepts/runde-keys";
import { composeAnswer, hasAnswer } from "../src/lib/concepts/answer-compose";
import {
  CONFIDENCE_LABEL, DEPTH_LABEL, DROPPED_LABEL, EDGE_LABEL, EXAM_PHASE_LABEL, FACET_LABEL, FAMILY_LABEL, KIND_LABEL, LANE_LABEL, REPORT_REASON_LABEL,
  STAGE_LABEL, TIER_LABEL, familyLabelOf, itemHeaderLabel, label, resultToastText, type LabelText,
} from "../src/lib/concepts/concept-labels";
import { REQUEUE_FAMILIES } from "../src/lib/concepts/concept-session";
import { CARD_KINDS, EDGE_TYPES, KIND_FACETS } from "../src/lib/concepts/concept-facts";
import { TEAM_UPLOAD_PHASES } from "../src/lib/concepts/concept-team-contract";
import type { Confidence, IntegrationForm, ItemFamily } from "../src/lib/concepts/concept-item-contract";
import {
  POLL_PENDING_MS, POLL_PENDING_SLOW_MS, POLL_QUEUE_IDLE_MS, POLL_QUEUE_MS,
  type AnswerMode, type AttemptView, type DeepGradeView, type DroppedWhat, type ExamPhase, type Lane, type RundeItemView,
} from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const deep = (mastery: number, verdict: "pass" | "fail" = "pass"): DeepGradeView => ({ mastery, verdict, sources: [], audit: "none", cardRev: 1, pages: [4] });
const view = (id: string, o: Partial<AttemptView> = {}): AttemptView => ({
  id, itemId: "i-chain", rundeId: "r1", state: "pending", regradable: false, gradedBy: "deep", confidence: null, guessed: false, dontKnow: false, countsAs: "pending",
  verdict: null, micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null, confidentError: "no", queuePos: null,
  label: { moduleCode: "M5", family: "chain", concept: null }, gradedAt: null, seen: false, ...o,
});

// §1 the key table (book §6.4 „Keyboard“; rows in order, first match wins)
console.log("keys");
const key = (k: string, o: Partial<KeyInput> = {}): KeyInput => ({
  key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
  defaultPrevented: false, composing: false, inText: false, ownsEnter: false, inForm: false, ...o,
});
const ctx = (o: Partial<KeyContext> = {}): KeyContext => ({
  phase: "answering", answerMode: "line", confidenceMode: "guess_flag", confidenceFocused: false, optionCount: 0, hasAnswer: false, armed: false, verdictChosen: false, ...o,
});
const act = (e: KeyInput, c: KeyContext) => keyAction(e, c)?.action ?? null;
const ENTER = key("Enter");
const IN_TEXT = { inText: true };
const CMD = { metaKey: true }, CTRL = { ctrlKey: true };

check("a key already handled (defaultPrevented) or mid-composition (IME) is never the Runde's",
  act(key("Enter", { defaultPrevented: true }), ctx({ phase: "verdict" })) === null &&
  act(key("Enter", { composing: true, inText: true }), ctx({ hasAnswer: true })) === null && act(key("2", { composing: true }), ctx({ answerMode: "choice", optionCount: 4 })) === null);
check("verdict: plain Enter on the root → next; in a text field, on a control that owns Enter, with Shift or ⌘ → nothing",
  act(ENTER, ctx({ phase: "verdict" })) === "next" && act(key("Enter", IN_TEXT), ctx({ phase: "verdict" })) === null &&
  act(key("Enter", { ownsEnter: true }), ctx({ phase: "verdict" })) === null && act(key("Enter", { shiftKey: true }), ctx({ phase: "verdict" })) === null &&
  act(key("Enter", CMD), ctx({ phase: "verdict" })) === null);
check("Alt+G toggles „geraten“ by code — the macOS option key types „©“ — also in the answer field; only under guess_flag",
  act(key("©", { code: "KeyG", altKey: true, inText: true }), ctx()) === "toggleGuess" && act(key("g", { code: "KeyG", altKey: true }), ctx({ answerMode: "choice" })) === "toggleGuess" &&
  act(key("©", { code: "KeyG", altKey: true }), ctx({ answerMode: "sheet", confidenceMode: "three" })) === null &&
  act(key("g", { code: "KeyG", altKey: true, ctrlKey: true, inText: true }), ctx()) === null && act(key("g", IN_TEXT), ctx()) === null);
check("1/2/3 in the focused confidence group pick the level (guess · unsure · sure); 4 and unfocused digits do not",
  act(key("1"), ctx({ answerMode: "sheet", confidenceMode: "three", confidenceFocused: true })) === "confidence1" &&
  act(key("2"), ctx({ answerMode: "chain", confidenceMode: "three", confidenceFocused: true })) === "confidence2" &&
  act(key("3"), ctx({ answerMode: "sheet", confidenceMode: "three", confidenceFocused: true })) === "confidence3" &&
  keyAction(key("4"), ctx({ answerMode: "sheet", confidenceMode: "three", confidenceFocused: true })) === null && act(key("1"), ctx({ answerMode: "sheet", confidenceMode: "three" })) === null);
check("⌘/Ctrl+Enter: a sheet or chain → its confidence group; line, sentence, list, statement, numbers → check; a choice and ⌘⇧Enter nothing",
  act(key("Enter", { ...CMD, inText: true }), ctx({ answerMode: "sheet", confidenceMode: "three" })) === "focusConfidence" &&
  act(key("Enter", { ...CTRL, inText: true }), ctx({ answerMode: "chain", confidenceMode: "three" })) === "focusConfidence" &&
  (["line", "sentence", "lines", "verdict", "numeric"] as const).every((m) => act(key("Enter", { ...CTRL, inText: true }), ctx({ answerMode: m })) === "check") &&
  act(key("Enter", CMD), ctx({ answerMode: "choice", optionCount: 4, hasAnswer: true })) === null &&
  act(key("Enter", { ...CMD, shiftKey: true, inText: true }), ctx({ answerMode: "line", hasAnswer: true })) === null);
check("plain Enter in a line: check with text, else arm „Weiß ich nicht“ (armed: the second Enter sends it)",
  act(key("Enter", IN_TEXT), ctx({ hasAnswer: true })) === "check" && act(key("Enter", IN_TEXT), ctx()) === "arm" &&
  act(key("Enter", IN_TEXT), ctx({ armed: true })) === "dontKnow");
check("plain Enter in a sentence: arms when empty, else the textarea's own newline; in a list always the newline",
  act(key("Enter", IN_TEXT), ctx({ answerMode: "sentence" })) === "arm" && act(key("Enter", IN_TEXT), ctx({ answerMode: "sentence", hasAnswer: true })) === null &&
  act(key("Enter", IN_TEXT), ctx({ answerMode: "lines", hasAnswer: true })) === null && act(key("Enter", IN_TEXT), ctx({ answerMode: "lines" })) === null);
const choice = (o: Partial<KeyContext> = {}) => ctx({ answerMode: "choice", optionCount: 4, ...o });
check("a choice outside text: 1–4 and A–D (either case) choose by 0-based position, never past the options",
  eq(keyAction(key("2"), choice()), { action: "choose", option: 1 }) && eq(keyAction(key("b"), choice()), { action: "choose", option: 1 }) &&
  eq(keyAction(key("D", { shiftKey: true }), choice()), { action: "choose", option: 3 }) && act(key("4"), choice({ optionCount: 3 })) === null &&
  act(key("d"), choice({ optionCount: 3 })) === null && act(key("2", IN_TEXT), choice()) === null && act(key("2", CTRL), choice()) === null);
check("a choice: Enter once chosen checks (on the root or a focused option); a control of its own keeps its Enter; unchosen Enter is swallowed",
  act(ENTER, choice({ hasAnswer: true })) === "check" && act(key("Enter", { ownsEnter: true }), choice({ hasAnswer: true })) === null &&
  act(ENTER, choice()) === "swallow");
check("a statement before its verdict: 1 Stimmt, 2 Stimmt nicht; after it, or in the reason field, digits are no keys",
  act(key("1"), ctx({ answerMode: "verdict" })) === "verdictTrue" && act(key("2"), ctx({ answerMode: "verdict" })) === "verdictFalse" &&
  act(key("1"), ctx({ answerMode: "verdict", verdictChosen: true })) === null && act(key("1", IN_TEXT), ctx({ answerMode: "verdict" })) === null &&
  act(key("3"), ctx({ answerMode: "verdict" })) === null);
check("any phase: a plain Enter on the root no row claims is swallowed (the dashboard's Enter never starts a v1 review); owned or typed Enter, Escape are not",
  (["checking", "summary", "loading", "submitted"] as const).every((p) => act(ENTER, ctx({ phase: p })) === "swallow") &&
  act(ENTER, ctx({ answerMode: "sheet", confidenceMode: "three" })) === "swallow" && act(key("Enter", { ownsEnter: true }), ctx({ phase: "summary" })) === null &&
  act(key("Enter", IN_TEXT), ctx({ answerMode: "numeric" })) === null && act(key("Escape"), ctx()) === null && act(key("Escape"), ctx({ phase: "verdict" })) === null);
check("OWNS_ENTER_SELECTOR: the list v1's dashboard shortcut held (it left on 2026-11-29), character for character",
  OWNS_ENTER_SELECTOR === 'a[href], button, summary, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"]');
check("REQUEUE_FAMILY_KEYS = concept-session › REQUEUE_FAMILIES ∪ {retry}",
  eq([...REQUEUE_FAMILY_KEYS].sort(), [...REQUEUE_FAMILIES, "retry"].sort()) && REQUEUE_FAMILY_KEYS.size === REQUEUE_FAMILIES.size + 1);

// §2 composeAnswer / hasAnswer, byte-equal to a190c7e's useConceptGrading
console.log("answer composition");
check("typed only: trimmed, no images", eq(composeAnswer("q1", "  Die Varianz ist das mittlere Abweichungsquadrat.  ", undefined, true),
  { text: "Die Varianz ist das mittlere Abweichungsquadrat.", sketches: [] }));
check("a scribble: the note after the text, the image labelled as the note names it (DE)", eq(composeAnswer("q1", "Siehe Skizze", "data:image/png;base64,SKZ", true), {
  text: "Siehe Skizze\n[Antwort handschriftlich gescribbelt — siehe Bild „Skizze 1“ unten]", sketches: [{ questionId: "q1", label: "Skizze 1", image: "data:image/png;base64,SKZ" }],
}));
check("a scribble alone (EN): the note is the text", eq(composeAnswer("q1", "", "data:image/png;base64,SKZ", false), {
  text: "[Answer scribbled by hand — see image \"Sketch 1\" below]", sketches: [{ questionId: "q1", label: "Sketch 1", image: "data:image/png;base64,SKZ" }],
}));
check("an empty answer stays empty", eq(composeAnswer("q3", "   ", undefined, true), { text: "", sketches: [] }));
check("hasAnswer: text or a scribble; whitespace or another question's text are not",
  eq([hasAnswer("q1", { q1: "  x " }, {}), hasAnswer("q1", { q1: "   " }, {}), hasAnswer("q1", {}, { q1: "data:x" }), hasAnswer("q1", { q2: "x" }, {})], [true, false, true, false]));

// §3 labels (Appendix A; every union value has DE and EN)
console.log("labels");
const FAMILIES = ["reverse_cue", "forward_cue", "set_recall", "statement", "single_choice", "case_choice", "deep", "chain", "procedure", "integration", "retry", "why_wrong"] as const satisfies readonly ItemFamily[];
const FORMS = ["duel", "methods_lens", "case", "study_chain", "study_design", "synthesis", "long_answer"] as const satisfies readonly IntegrationForm[];
const DROPPED = ["reviews_t1", "reviews_t2", "intake", "deep_repeat", "deep_start", "integration", "exam_window", "no_item", "sweeps"] as const satisfies readonly DroppedWhat[];
const CONFIDENCES = ["guess", "unsure", "sure"] as const satisfies readonly Confidence[];
const PHASES = ["term", "runup", "window", "freeze", "eve", "examDay", "dormant"] as const satisfies readonly ExamPhase[];
const LANES = ["breadth", "depth", "format"] as const satisfies readonly Lane[];
// a value added to a union fails the typecheck here until the list (and the map) names it
type Missing = Exclude<ItemFamily, (typeof FAMILIES)[number]> | Exclude<IntegrationForm, (typeof FORMS)[number]> | Exclude<DroppedWhat, (typeof DROPPED)[number]>
  | Exclude<Confidence, (typeof CONFIDENCES)[number]> | Exclude<ExamPhase, (typeof PHASES)[number]> | Exclude<Lane, (typeof LANES)[number]>;
const complete: [Missing] extends [never] ? true : false = true;
const both = (t: LabelText | undefined) => !!t && !!t.de.trim() && !!t.en.trim();
const covers = (map: Readonly<Record<string, LabelText>>, keys: readonly string[]) => keys.every((k) => both(map[k])) && Object.keys(map).length === keys.length;
check("families ∪ integration forms ∪ relearn, depth, confidence, dropped, lanes, exam phases, KINDs, edges: DE and EN each, no extra key",
  complete && covers(FAMILY_LABEL, [...FAMILIES, ...FORMS, "relearn"]) && covers(DEPTH_LABEL, ["1", "2", "3", "4"]) && covers(CONFIDENCE_LABEL, CONFIDENCES) &&
  covers(DROPPED_LABEL, DROPPED) && covers(LANE_LABEL, LANES) && covers(EXAM_PHASE_LABEL, PHASES) && covers(KIND_LABEL, CARD_KINDS) && covers(EDGE_LABEL, EDGE_TYPES) &&
  covers(TIER_LABEL, ["T1", "T2", "T3"]));
const missingFacets = CARD_KINDS.flatMap((k) => KIND_FACETS[k].filter((f) => !both(FACET_LABEL[k][f])).map((f) => `${k}.${f}`));
check("every facet key of every KIND (concept-facts › KIND_FACETS at HEAD) has DE and EN, in render order", !missingFacets.length &&
  CARD_KINDS.every((k) => eq(Object.keys(FACET_LABEL[k]), KIND_FACETS[k])), missingFacets.join(", "));
const itemsRoute = readFileSync(new URL("../src/app/api/concepts/items/[id]/route.ts", import.meta.url), "utf8");
const reasons = /const REASONS: readonly ReportReason\[\] = \[([^\]]+)\]/.exec(itemsRoute)?.[1].match(/"[a-z_]+"/g)?.map((r) => r.slice(1, -1)) ?? [];
check("report reasons in the items route's order, each with DE and EN (Appendix A)",
  reasons.length === 7 && eq(Object.keys(REPORT_REASON_LABEL), reasons) && covers(REPORT_REASON_LABEL, reasons) &&
  REPORT_REASON_LABEL.slide_differs.de === "Folie sagt etwas anderes" && REPORT_REASON_LABEL.leak.en === "The answer is in the question", reasons.join(","));
check("the build stages read the upload phases' text, in stage order",
  eq(Object.keys(STAGE_LABEL), ["read", "build", "verify", "quick", "link", "deep"]) && eq(Object.values(STAGE_LABEL), TEAM_UPLOAD_PHASES.map((p) => ({ de: p.de, en: p.en }))));
check("dropped: exam sweeps are „Klausur-Wiederholungen“ (never the T2 reviews), unwritten items and connection items as worded",
  DROPPED_LABEL.sweeps.de === "Klausur-Wiederholungen" && DROPPED_LABEL.sweeps.en === "exam reviews" && DROPPED_LABEL.reviews_t2.de === "Wiederholungen (T2)" &&
  DROPPED_LABEL.no_item.de === "Fragen werden noch geschrieben" && DROPPED_LABEL.integration.de === "Verknüpfungsfragen");
check("label: the UI language's text, an unknown key (a number too) as itself",
  label(LANE_LABEL, "format", true) === "Klausur & Rechnen" && label(LANE_LABEL, "format", false) === "Exam & calculation" && label(DEPTH_LABEL, 3, false) === "Case" &&
  label(LANE_LABEL, "procedure", true) === "procedure" && label(DEPTH_LABEL, 5, true) === "5");
check("familyLabelOf: a deep item by its depth, without one „Tiefenfrage“; an integration item by its form, without one „Verbindungsfrage“",
  familyLabelOf({ family: "deep", depth: 1 }, true) === "Erklären" && familyLabelOf({ family: "deep", depth: 4 }, false) === "Transfer" &&
  familyLabelOf({ family: "deep", depth: 2 }, false) === "Contrast" && familyLabelOf({ family: "deep" }, true) === "Tiefenfrage" && familyLabelOf({ family: "deep", depth: null }, false) === "Deep question" &&
  familyLabelOf({ family: "integration", integrationForm: "case" }, true) === "Fall über Module" && familyLabelOf({ family: "integration", integrationForm: "duel" }, false) === "Theory duel" &&
  familyLabelOf({ family: "integration" }, true) === "Verbindungsfrage" && familyLabelOf({ family: "integration", integrationForm: null }, false) === "Connection question");
check("familyLabelOf: a relearn twin „Wiederholung“ whatever its family; the rest by family (Kurzfrage, Aufzählen, Nachfassen …)",
  familyLabelOf({ family: "reverse_cue", labelKey: "relearn" }, true) === "Wiederholung" && familyLabelOf({ family: "deep", depth: 3, labelKey: "relearn" }, false) === "Relearn" &&
  familyLabelOf({ family: "forward_cue" }, true) === "Kurzfrage" && familyLabelOf({ family: "set_recall" }, true) === "Aufzählen" &&
  familyLabelOf({ family: "why_wrong" }, true) === "Nachfassen" && familyLabelOf({ family: "single_choice" }, false) === "Single choice" && familyLabelOf({ family: "chain" }, true) === "Studienkette");
const deepItem = { family: "deep" as const, integrationForm: null, labelKey: null, depth: 2 as const, headerConcept: "Varianz" };
check("itemHeaderLabel: the concept where the header allows it, else the family label",
  itemHeaderLabel(deepItem, true) === "Varianz" && itemHeaderLabel({ ...deepItem, headerConcept: null }, true) === "Abgrenzen" &&
  itemHeaderLabel({ ...deepItem, family: "integration", integrationForm: "study_design", depth: null, headerConcept: null }, false) === "Plan a study");
const result = (family: ItemFamily, d: DeepGradeView | null, o: Partial<AttemptView> = {}): Pick<AttemptView, "label" | "deep" | "state" | "countsAs" | "verdict"> =>
  ({ label: { moduleCode: "M5", family, concept: "Varianz" }, deep: d, state: "graded", countsAs: "correct", verdict: null, ...o });
check("resultToastText: „Ergebnis da: {module} · {family} — {verdict word}“ / \"Result ready: …\" — never a percentage (D6); a micro grade by its word, nothing to say: no suffix",
  resultToastText(result("deep", deep(80)), true) === "Ergebnis da: M5 · Tiefenfrage — Richtig" && resultToastText(result("integration", deep(65, "fail")), false) === "Result ready: M5 · Connection question — Not quite" &&
  resultToastText(result("forward_cue", null, { verdict: { result: "partial", sources: [], overridable: false }, countsAs: "miss" }), true) === "Ergebnis da: M5 · Kurzfrage — Teilweise richtig" &&
  resultToastText(result("forward_cue", null, { state: "pending", countsAs: "pending" }), true) === "Ergebnis da: M5 · Kurzfrage");

// §4 answers as the Runde route reads them; poll cadence
console.log("answers and polls");
const item = (id: string, answerMode: AnswerMode, o: Partial<RundeItemView> = {}): RundeItemView => ({
  id, family: "reverse_cue", integrationForm: null, labelKey: null, answerMode, gradedBy: "code", confidenceMode: "guess_flag", moduleCode: "M5", moduleName: "Statistik II",
  headerLecture: "VL 2", headerConcept: null, depth: null, kind: null, text: "", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const T = { clientAttemptId: "c-1", answerMs: 4200 };
const body = (it: RundeItemView, d: Parameters<typeof answerOf>[1], o: Partial<Parameters<typeof attemptBody>[1]> = {}) => JSON.stringify(attemptBody(answerOf(it, d), { ...T, ...o }));
check("a line: the trimmed text, geraten under guess_flag", body(item("i-var", "line"), { text: "  Varianz ", guessed: true }) ===
  '{"action":"attempt","itemId":"i-var","clientAttemptId":"c-1","text":"Varianz","confidence":null,"guessed":true,"dontKnow":false,"answerMs":4200}');
check("a list: one member per non-empty line, trimmed", body(item("i-lage", "lines"), { text: "Mittelwert\n  Median \n\nModus\ngeometrisches Mittel\nharmonisches Mittel\n" }) ===
  '{"action":"attempt","itemId":"i-lage","clientAttemptId":"c-1","members":["Mittelwert","Median","Modus","geometrisches Mittel","harmonisches Mittel"],"confidence":null,"guessed":false,"dontKnow":false,"answerMs":4200}');
check("a choice: its letter only (text ignored)", body(item("i-robust", "choice"), { choice: "B", text: "Median" }) ===
  '{"action":"attempt","itemId":"i-robust","clientAttemptId":"c-1","choice":"B","confidence":null,"guessed":false,"dontKnow":false,"answerMs":4200}');
check("a statement: its verdict with the trimmed reason", body(item("i-stmt", "verdict", { family: "statement", gradedBy: "flash" }), { verdict: false, reason: " Die Standardabweichung ist die Wurzel der Varianz. " }) ===
  '{"action":"attempt","itemId":"i-stmt","clientAttemptId":"c-1","verdict":false,"reason":"Die Standardabweichung ist die Wurzel der Varianz.","confidence":null,"guessed":false,"dontKnow":false,"answerMs":4200}');
const sheet = item("i-deep", "sheet", { family: "deep", gradedBy: "pro", confidenceMode: "three" });
const composed = composeAnswer("i-deep", "Die Standardabweichung hat die Einheit der Daten.", "data:image/png;base64,SKZ", true);
const deepBody = attemptBody({ ...answerOf(sheet, { guessed: true }), text: composed.text, confidence: "unsure" }, { clientAttemptId: "c-2", answerMs: 95_250.6, sketches: composed.sketches });
check("a deep answer: the composed text, its confidence, sketches as label and image only (never geraten on a sheet)", JSON.stringify(deepBody) ===
  '{"action":"attempt","itemId":"i-deep","clientAttemptId":"c-2","text":"Die Standardabweichung hat die Einheit der Daten.\\n[Antwort handschriftlich gescribbelt — siehe Bild „Skizze 1“ unten]","sketches":[{"label":"Skizze 1","image":"data:image/png;base64,SKZ"}],"confidence":"unsure","guessed":false,"dontKnow":false,"answerMs":95251}',
  JSON.stringify(deepBody));
check("„Weiß ich nicht“ and empty fields: undefined values and an empty sketch list are left out; a broken time reads 0",
  JSON.stringify(attemptBody({ ...answerOf(item("i-var", "line"), undefined), dontKnow: true }, { ...T, answerMs: Number.NaN, sketches: [] })) ===
  '{"action":"attempt","itemId":"i-var","clientAttemptId":"c-1","confidence":null,"guessed":false,"dontKnow":true,"answerMs":0}' &&
  attemptBody(answerOf(item("i-var", "line"), { text: "x" }), { ...T, answerMs: -40 }).answerMs === 0 &&
  eq(Object.keys(attemptBody(answerOf(item("i-var", "line"), { text: "x" }), { ...T, sketches: [] })), ["action", "itemId", "clientAttemptId", "text", "confidence", "guessed", "dontKnow", "answerMs"]));
check("numbers: the filled fields (trimmed) and the self-explanation", eq(answerOf(item("i-p", "numeric", { family: "procedure" }), { fields: { mean: " 4,5 ", sd: "  " }, reason: " n − 1 im Nenner " }),
  { itemId: "i-p", confidence: null, guessed: false, dontKnow: false, fields: { mean: "4,5" }, reason: "n − 1 im Nenner" }));
check("hasQuickAnswer: a statement needs its verdict (the reason alone is not enough); blank lines, an unchosen option are no answer",
  !hasQuickAnswer(item("i-stmt", "verdict"), { reason: "Weil …" }) && hasQuickAnswer(item("i-stmt", "verdict"), { verdict: true }) &&
  !hasQuickAnswer(item("i-lage", "lines"), { text: " \n \n" }) && hasQuickAnswer(item("i-lage", "lines"), { text: "Median" }) &&
  !hasQuickAnswer(item("i-robust", "choice"), { text: "B" }) && hasQuickAnswer(item("i-robust", "choice"), { choice: "B" }) &&
  !hasQuickAnswer(item("i-var", "line"), { text: "   " }) && !hasQuickAnswer(item("i-p", "numeric"), { fields: { mean: " " } }) && hasQuickAnswer(item("i-p", "numeric"), { fields: { mean: "4" } }));
check("the Runde's poll: 4 s, 12 s from 3 minutes unchanged",
  pendingPollMs(0) === POLL_PENDING_MS && pendingPollMs(179_999) === 4_000 && pendingPollMs(180_000) === POLL_PENDING_SLOW_MS && POLL_PENDING_SLOW_MS === 12_000);
check("the queue's poll: 5 s, 30 s from 2 minutes unchanged",
  queuePollMs(0) === POLL_QUEUE_MS && queuePollMs(119_999) === 5_000 && queuePollMs(120_000) === POLL_QUEUE_IDLE_MS && POLL_QUEUE_IDLE_MS === 30_000);
check("a poll applies only at the epoch it was sent in, with nothing in flight", acceptPoll(3, 3, 0) && !acceptPoll(2, 3, 0) && !acceptPoll(3, 3, 1));

// §5 landings (the rail's „Neue Ergebnisse“, the toasts)
console.log("landings");
const steps = [view("a-st-1", { next: { stepId: "s2", text: "Welcher Test passt?", reference: "Referenz: …" } }),
  view("a-st-2", { next: { stepId: "s3", text: "Wie liest du p = .03?", reference: "Referenz: …" } }), view("a-st-3")];
const graded = steps.map((a) => ({ ...a, state: "graded" as const, countsAs: "correct" as const, deep: deep(70) }));
check("a chain's three graded steps land once — the last", eq(landedOf(Object.fromEntries(steps.map((a) => [a.id, a])), graded).map((a) => a.id), ["a-st-3"]));
const appealed = view("a-ap", { itemId: "i-deep", state: "graded", countsAs: "correct", deep: deep(60), appeal: { state: "pending", source: null, cardPatched: false } });
const ruling = (state: "raised" | "error") => ({ ...appealed, appeal: { state, source: null, cardPatched: false } });
const settled = view("a-sd", { itemId: "i-sd", state: "graded", countsAs: "correct" });
check("an appeal ruling lands, an error does not; nor a grade first seen settled, nor one graded before",
  landedOf({ "a-ap": appealed }, [ruling("raised")]).length === 1 && landedOf({ "a-ap": appealed }, [ruling("error")]).length === 0 &&
  landedOf({}, [settled]).length === 0 && landedOf({ "a-sd": settled }, [settled]).length === 0 &&
  eq(landedOf({ "a-sd": view("a-sd", { itemId: "i-sd" }) }, [{ ...settled, state: "ungraded" }, { ...settled, id: "a-other" }]).map((a) => a.id), ["a-sd"]));

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (keys, composition, labels, answers) checks passed");
