// @suite conceptui
// Konzept-Lernen team engine — the Runde's instant feedback (book §6.4 „Instant feedback“, report and appeal; Appendix A; D6, [owner,
// 2026-10-23]: „Prüfen“ shows only the verdict and what the PDF says): ConceptVerdict per result — its headline, a statement's key, the
// slides' quotes in order and nothing a model wrote or code rendered from the key —, „Wird bewertet …“, „Ich meinte das“, the deep „Weiß
// ich nicht“, „Weiter“; ConceptSourceLine (a figure's no words, a Musterlösung quote without a link). Static markup plus the hook-free
// views' element trees for their taps. Pure, statistics fixtures (STAT2 Statistik II, VL 3 Lagemaße). ConceptTrust, ConceptDeepResult,
// ConceptRundeSummary: tests/test-concept-ui-results-2.ts.
import { createElement as h, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptDeepResult } from "../src/components/concepts/ConceptDeepResult";
import { ConceptSourceLine } from "../src/components/concepts/ConceptSourceLine";
import { ConceptReportMenu, ConceptVerdictTrust, type ConceptVerdictTrustProps } from "../src/components/concepts/ConceptTrust";
import { ConceptVerdict, type ConceptVerdictProps } from "../src/components/concepts/ConceptVerdict";
import { sourceHref } from "../src/lib/concepts/runde-results";
import { REQUEUE_FAMILIES } from "../src/lib/concepts/concept-session";
import { REQUEUE_FAMILY_KEYS, type AttemptActions } from "../src/lib/concepts/runde-state";
import type { AttemptView, DeepGradeView, RundeItemView, SourceRef, VerdictView } from "../src/lib/concepts/study-views";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── markup and element-tree helpers ──
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#x27;": "'", "&#39;": "'" };
/** The text a reader sees: tags as spaces, entities decoded, whitespace collapsed. */
const text = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]).replace(/\s+/g, " ").trim();
const render = (el: ReactElement) => renderToStaticMarkup(el);
type El = ReactElement<{ children?: ReactNode; onClick?: () => void; [k: string]: unknown }>;
/** Every element of a tree as written (components stay unexpanded). */
function walk(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) { out.push(node as El); walk((node.props as { children?: ReactNode }).children, out); }
  return out;
}
function textIn(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textIn).join("");
  return isValidElement(node) ? textIn((node.props as { children?: ReactNode }).children) : "";
}
/** Presses the first control whose text or aria-label holds `name`; false when there is none. */
function press(tree: ReactNode, name: string): boolean {
  const el = walk(tree).find((e) => typeof e.props.onClick === "function" && (textIn(e).includes(name) || e.props["aria-label"] === name));
  el?.props.onClick?.();
  return !!el;
}
const ofType = (tree: ReactNode, type: unknown) => walk(tree).filter((e) => e.type === type);

// ── fixtures (statistics) ──
const SRC: SourceRef = {
  lectureId: "lec-lage", lectureNo: 3, lectureTitle: "Lagemaße", moduleCode: "STAT2", sourceId: "src-lage", page: 12,
  anchor: "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften.", anchorKind: "text",
};
const item = (o: Partial<RundeItemView> = {}): RundeItemView => ({
  id: "it-median", family: "reverse_cue", integrationForm: null, labelKey: null, answerMode: "line", gradedBy: "code", confidenceMode: "guess_flag",
  moduleCode: "STAT2", moduleName: "Statistik II", headerLecture: "VL 3", headerConcept: null, depth: null, kind: null,
  text: "Welches Lagemaß teilt die geordnete Stichprobe in zwei gleich große Hälften?", intake: false, criterion: null, examFormat: false, refresh: false, estSeconds: 20, ...o,
});
const verdict = (o: Partial<VerdictView> = {}): VerdictView => ({ result: "correct", sources: [SRC], overridable: false, ...o });
const attempt = (o: Partial<AttemptView> = {}): AttemptView => ({
  id: "at-1", itemId: "it-median", rundeId: "ru-1", state: "graded", regradable: false, gradedBy: "code", confidence: null, guessed: false, dontKnow: false,
  countsAs: "correct", verdict: verdict(), micro: null, deep: null, appeal: null, appealAllowed: false, retry: null, followUp: null, next: null,
  confidentError: "no", queuePos: null, label: { moduleCode: "STAT2", family: "reverse_cue", concept: null },
  gradedAt: "2026-10-06T08:00:00.000Z", seen: false, ...o,
});
const missed = (o: Partial<AttemptView> = {}, v: Partial<VerdictView> = {}) => attempt({ countsAs: "miss", verdict: verdict({ result: "wrong", ...v }), ...o });
const RANG: SourceRef = { ...SRC, page: 14, anchor: "Der Median hängt nur von der Rangfolge ab, nicht von den Abständen." };
const deepGrade = (o: Partial<DeepGradeView> = {}): DeepGradeView => ({ mastery: 35, verdict: "fail", sources: [RANG], audit: "none", cardRev: 4, pages: [12, 14], ...o });
const calls: unknown[][] = [];
const actions: AttemptActions = {
  override: async (id) => { calls.push(["override", id]); },
  regrade: async (id) => { calls.push(["regrade", id]); },
  appeal: async (id, t) => { calls.push(["appeal", id, t]); },
  report: async (itemId, reason, note, attemptId) => { calls.push(["report", itemId, reason, note, attemptId]); },
  openTrust: (form) => { calls.push(["openTrust", form]); },
  closeTrust: () => { calls.push(["closeTrust"]); },
};
const nextRef = { current: null };
const vprops = (o: Partial<ConceptVerdictProps> = {}): ConceptVerdictProps => ({
  item: item(), attempt: attempt(), reported: false, language: "german", actions, trust: null,
  onNext: () => { calls.push(["next"]); }, nextRef, ...o,
});
const vtext = (o: Partial<ConceptVerdictProps> = {}) => text(render(h(ConceptVerdict, vprops(o))));
const vhtml = (o: Partial<ConceptVerdictProps> = {}) => render(h(ConceptVerdict, vprops(o)));
/** Nothing on the screen but the verdict and the PDF (D6): none of the old lines, keys, counts or notes. */
const GONE = ["Gesucht war", "Nicht genannt", "Verwechselt", "geschrieben", "fehlt", "bestätigt", "Kommt nochmal", "Kommt in dieser Runde", "Sitzt für heute",
  "Morgen wieder", "Vergleiche mit der Folie", "Begründung wird geprüft", "Sicher und falsch", "Schon gewusst", "Warum", "Deine Antwort", "Tippfehler", "Die Aussage:", "von 5"];
const clean = (t: string) => GONE.every((g) => !t.includes(g));

// §1 the source line
console.log("source line");
const src = (o: Partial<SourceRef> = {}, withAnchor = false, language = "german") => render(h(ConceptSourceLine, { source: { ...SRC, ...o }, language, withAnchor }));
check("the link carries ?source= and #page=", src().includes('href="/api/concepts/source/lec-lage?source=src-lage#page=12"'));
check("without a source id only the page fragment", src({ sourceId: null }).includes('href="/api/concepts/source/lec-lage#page=12"'));
check("a page unknown: „Seite unbekannt“ and no fragment",
  src({ page: null }).includes('href="/api/concepts/source/lec-lage?source=src-lage"') && text(src({ page: null })).startsWith("Seite unbekannt · STAT2 · VL 3 Lagemaße"));
check("it opens in a new tab (target _blank, rel noopener)", /target="_blank"/.test(src()) && /rel="noopener"/.test(src()));
check("„Folie 12 · STAT2 · VL 3 Lagemaße“ and „Folie öffnen“", text(src()) === "Folie 12 · STAT2 · VL 3 Lagemaße Folie öffnen");
check("withAnchor quotes the anchor first", text(src({}, true)).startsWith(`„${SRC.anchor}“ Folie 12`) && !text(src()).includes(SRC.anchor as string));
check("a figure anchor: „Abbildung auf Folie 12“ and its link — no words even withAnchor (it names the drawing, D6)",
  text(src({ anchorKind: "figure" })).startsWith("Abbildung auf Folie 12 · STAT2") && text(src({ anchorKind: "figure" }, true)) === "Abbildung auf Folie 12 · STAT2 · VL 3 Lagemaße Folie öffnen");
check("an image anchor: „aus Bild gelesen · S. 12“ beside the link; a text anchor never",
  text(src({ anchorKind: "image" })).endsWith("Folie öffnen aus Bild gelesen · S. 12") && !text(src()).includes("aus Bild"));
check("English: Slide / lecture / Open slide / read from an image · p.",
  text(src({ anchorKind: "image" }, false, "english")) === "Slide 12 · STAT2 · lecture 3 Lagemaße Open slide read from an image · p. 12");
const sheet = (page: number | null, language = "german") => src({ sheet: true, page, anchor: "t = 2,36", lectureId: "", sourceId: null }, true, language);
check("a Musterlösung quote: its words, „Musterlösung S. 3“ (EN „Model solution p. 3“), no page: „Musterlösung“ — never a link",
  text(sheet(3)) === "„t = 2,36“ Musterlösung S. 3" && text(sheet(3, "english")) === "“t = 2,36” Model solution p. 3" && text(sheet(null)) === "„t = 2,36“ Musterlösung" && !sheet(3).includes("href"));
check("sourceHref encodes its ids", sourceHref({ lectureId: "a/b", sourceId: "c d", page: 2 }) === "/api/concepts/source/a%2Fb?source=c%20d#page=2");

// §2 surfaces: the verdict and the PDF
console.log("verdict surfaces");
const QUOTE = `„${SRC.anchor}“ Folie 12 · STAT2 · VL 3 Lagemaße Folie öffnen`;
const ok = vhtml();
check("correct: sage surface „Richtig“, then the slide's words and line", ok.includes("bg-(--grade-pass-wash)") && text(ok).startsWith(`Richtig ${QUOTE}`) && clean(text(ok)));
const wrong = vhtml({ attempt: missed() });
check("wrong: clay surface „Nicht ganz“, then the slide — no key („Gesucht war“), no line", wrong.includes("bg-(--grade-fail-wash)") && text(wrong).startsWith(`Nicht ganz ${QUOTE}`) && clean(text(wrong)));
const part = vhtml({ attempt: missed({}, { result: "partial" }) });
check("partial: „Teilweise richtig“ on the ink surface (R2-UI-06: mid fails AA), no icon, then the slide",
  text(part).startsWith(`Teilweise richtig ${QUOTE}`) && /<h3[^>]*text-ink-900[^>]*><span[^>]*>Teilweise richtig/.test(part) && clean(text(part)));
const dk = vhtml({ attempt: missed({ dontKnow: true }, { result: "dont_know" }) });
check("„Weiß ich nicht“: neutral surface „So steht es auf der Folie:“ + the slide", dk.includes("bg-paper-2") && !dk.includes("wash") && text(dk).startsWith(`So steht es auf der Folie: ${QUOTE}`) && clean(text(dk)));
const pend = vtext({ attempt: attempt({ state: "pending", countsAs: "pending", gradedBy: "micro", verdict: verdict({ result: "dont_know" }) }) });
check("pending: „So steht es auf der Folie:“, beside it the quiet „Wird bewertet …“ (where the verdict will stand), then the slide; no trust action yet",
  pend.startsWith(`So steht es auf der Folie: Wird bewertet … ${QUOTE}`) && !pend.includes("Folie sagt etwas anderes") && clean(pend), pend);
const ung = vtext({ attempt: attempt({ state: "ungraded", countsAs: "none", regradable: true, verdict: verdict({ result: "dont_know" }) }) });
check("ungraded: the slide and „Nicht bewertet — erneut bewerten“, never „Wird bewertet …“", ung.startsWith("So steht es auf der Folie:") && ung.includes("Nicht bewertet — erneut bewerten") && !ung.includes("Wird bewertet"));
check("„Erst ansehen“ (void, its slide shown): the slide alone",
  vtext({ attempt: attempt({ state: "void", countsAs: "void", verdict: verdict({ result: "dont_know" }) }) }).startsWith(`So steht es auf der Folie: ${QUOTE} Frage melden`));
check("no quote to show: „Notiert — die Folie hat dazu keinen Satz.“ (no colon promising one)",
  vtext({ attempt: missed({ dontKnow: true }, { result: "dont_know", sources: [] }) }).startsWith("Notiert — die Folie hat dazu keinen Satz."));
const two = vtext({ attempt: missed({}, { sources: [SRC, { ...SRC, page: 13, anchor: "Bei Ausreißern bleibt der Median stabil." }, { ...SRC, page: 15, anchor: "Skizze", anchorKind: "figure" }] }) });
check("every bound fact's quote in the server's order (key fact first); a figure: its slide only, no words",
  two.startsWith(`Nicht ganz ${QUOTE} „Bei Ausreißern bleibt der Median stabil.“ Folie 13`) && two.includes("Abbildung auf Folie 15 · STAT2 · VL 3 Lagemaße Folie öffnen") && !two.includes("Skizze"));
check("an image anchor keeps „aus Bild gelesen · S. 12“", vtext({ attempt: missed({}, { sources: [{ ...SRC, anchorKind: "image" }] }) }).includes("Folie öffnen aus Bild gelesen · S. 12"));
check("an override he confirmed reads „Richtig“ alone (no line)", vtext({ attempt: attempt({ gradedBy: "override", countsAs: "weak" }) }).startsWith(`Richtig ${QUOTE}`));
check("English: Correct / Not quite / Partly correct / Here's what the slide says / Being graded",
  vtext({ language: "english" }).startsWith("Correct") && vtext({ attempt: missed(), language: "english" }).startsWith(`Not quite “${SRC.anchor}”`) &&
  vtext({ attempt: missed({}, { result: "partial" }), language: "english" }).startsWith("Partly correct") &&
  vtext({ attempt: attempt({ state: "pending", countsAs: "pending", verdict: verdict({ result: "dont_know" }) }), language: "english" }).includes("Here's what the slide says: Being graded … “") &&
  vtext({ attempt: attempt({ state: "pending", countsAs: "pending", verdict: verdict({ result: "dont_know" }) }), language: "english" }).includes("Being graded …"));

// §3 a list, a single choice, a statement: the same verdict and slide, a statement its key
console.log("list, single choice, statement");
const setItem = item({ id: "it-lage", family: "set_recall", answerMode: "lines", set: { ordered: false, showSize: true, size: 5 } });
const members = ["Modus", "Median", "Arithmetisches Mittel"].map((m, i): SourceRef => ({ ...SRC, page: 20 + i, anchor: `${m}: ein Lagemaß` }));
const list = vtext({ item: setItem, attempt: missed({ itemId: "it-lage" }, { result: "partial", sources: members }) });
check("a list: its verdict over each member's slide line, no ✓/✗, no count, no „Nicht genannt“",
  list.startsWith("Teilweise richtig „Modus: ein Lagemaß“ Folie 20") && list.includes("„Arithmetisches Mittel: ein Lagemaß“ Folie 22") && clean(list), list);
const scItem = item({ id: "it-sc", family: "single_choice", answerMode: "choice" });
check("single choice: no option text, no „Warum B nicht stimmt“ — the verdict and the slide", vtext({ item: scItem, attempt: missed() }).startsWith(`Nicht ganz ${QUOTE}`));
const stItem = item({ id: "it-st", family: "statement", answerMode: "verdict" });
check("statement: one line of its key („Die Aussage stimmt nicht.“ / „Die Aussage stimmt.“), then the slide — no correction text",
  vtext({ item: stItem, attempt: missed({}, { statementTruth: false }) }).startsWith(`Nicht ganz Die Aussage stimmt nicht. ${QUOTE}`) &&
  vtext({ item: stItem, attempt: attempt({ verdict: verdict({ statementTruth: true }) }) }).startsWith(`Richtig Die Aussage stimmt. ${QUOTE}`) &&
  vtext({ item: stItem, attempt: attempt({ verdict: verdict({ statementTruth: true }) }), language: "english" }).startsWith("Correct The statement is true."));
// [owner, 2026-11-24] „Fall zum Ankreuzen“ (case_choice): the right option — the concept's name — is its key line
const caseItem = item({ id: "it-case", family: "case_choice", answerMode: "choice", headerLecture: "" });
const caseQuick = (language: string) => text(render(h(ConceptDeepResult, { attempt: missed({ itemId: "it-case" }, { rightOption: "Standardfehler" }), deep: null, label: "Fall zum Ankreuzen", language, open: true, actions: null, trust: null })));
check("a ticked case: one line of its key („Richtig ist: …“ / \"The right answer: …\"), then the slide — under „Prüfen“ and in a result opened later",
  vtext({ item: caseItem, attempt: missed({ itemId: "it-case" }, { rightOption: "Standardfehler" }) }).startsWith(`Nicht ganz Richtig ist: Standardfehler ${QUOTE}`) &&
  vtext({ item: caseItem, attempt: attempt({ itemId: "it-case", verdict: verdict({ rightOption: "Standardfehler" }) }), language: "english" }).startsWith("Correct The right answer: Standardfehler") &&
  caseQuick("german").includes(`Richtig ist: Standardfehler ${QUOTE}`) && caseQuick("english").includes("The right answer: Standardfehler") &&
  clean(vtext({ item: caseItem, attempt: missed({ itemId: "it-case" }, { rightOption: "Standardfehler" }) })) && !vtext({ item: scItem, attempt: missed() }).includes("Richtig ist"));
check("REQUEUE_FAMILY_KEYS = concept-session › REQUEUE_FAMILIES ∪ retry (a ticked case is never requeued)", eq([...REQUEUE_FAMILY_KEYS].sort(), [...REQUEUE_FAMILIES, "retry"].sort()) && !REQUEUE_FAMILY_KEYS.has("case_choice"));

// §4 under a miss: „Ich meinte das“, the slide, the report menu
console.log("trust under a miss");
const typo = missed({}, { overridable: true });
calls.length = 0;
const tree = ConceptVerdict(vprops({ attempt: typo }));
// [review 10-24] the trust row is its own (hook-free) component, shared with the summary and the day view: expanded here for its taps
const trustEl = ofType(tree, ConceptVerdictTrust)[0] as unknown as ReactElement<ConceptVerdictTrustProps> | undefined;
const trustTree = trustEl ? ConceptVerdictTrust(trustEl.props) : null;
check("overridable miss: „Ich meinte das“ → actions.override(attempt)", press(trustTree, "Ich meinte das") && eq(calls, [["override", "at-1"]]));
calls.length = 0;
check("„Folie sagt etwas anderes“ reports slide_differs for this answer", press(trustTree, "Folie sagt etwas anderes") && eq(calls, [["report", "it-median", "slide_differs", null, "at-1"]]));
const menu = ofType(tree, ConceptReportMenu)[0];
check("„Frage melden“: the report menu after the answer", !!menu && menu.props.beforeAnswer === false && menu.props.attemptId === "at-1" && menu.props.itemId === "it-median");
check("not overridable: no „Ich meinte das“ and no refusal line", !vtext({ attempt: missed() }).includes("Ich meinte das") && clean(vtext({ attempt: missed() })));
check("a pass: neither „Ich meinte das“ nor „Folie sagt etwas anderes“ (the menu stays)",
  !text(ok).includes("Ich meinte das") && !text(ok).includes("Folie sagt etwas anderes") && text(ok).includes("Frage melden"));
const rep = vtext({ attempt: typo, reported: true });
check("reported: the thanks line, no override, no slide report", rep.includes("Danke — die Frage zählt nicht und wird geprüft.") && !rep.includes("Ich meinte das") && !rep.includes("Folie sagt"));

// §5 „Weiter“ and the deep „Weiß ich nicht“
console.log("Weiter, deep result");
const weiter = (o: Partial<ConceptVerdictProps>) => walk(ConceptVerdict(vprops(o))).find((e) => e.type === "button" && textIn(e).includes("Weiter"));
check("„Weiter“: btn-primary after a pass, btn-ink after a miss, a partial and on the neutral surface",
  /btn-primary/.test(String(weiter({})?.props.className)) && /btn-ink/.test(String(weiter({ attempt: missed() })?.props.className)) &&
  /btn-ink/.test(String(weiter({ attempt: missed({}, { result: "partial" }) })?.props.className)) && /btn-ink/.test(String(weiter({ attempt: missed({}, { result: "dont_know" }) })?.props.className)));
calls.length = 0;
check("„Weiter“ → onNext; its ref is the Runde's nextRef; described by the headline",
  press(ConceptVerdict(vprops()), "Weiter") && eq(calls, [["next"]]) && weiter({})?.props.ref === nextRef && weiter({})?.props["aria-describedby"] === "concept-verdict-at-1");
const deepItem = item({ id: "it-deep", family: "deep", answerMode: "sheet", gradedBy: "pro", confidenceMode: "three", depth: 2 });
const deepDk = attempt({ itemId: "it-deep", verdict: null, dontKnow: true, countsAs: "miss", deep: deepGrade(), label: { moduleCode: "STAT2", family: "deep", concept: null } });
const dr = ofType(ConceptVerdict(vprops({ item: deepItem, attempt: deepDk })), ConceptDeepResult)[0];
check("a deep „Weiß ich nicht“ (verdict null, deep set): ConceptDeepResult open, labelled by the family at its depth",
  !!dr && dr.props.open === true && dr.props.label === "Abgrenzen" && dr.props.attempt === deepDk && !dr.props.onToggle);
const drText = vtext({ item: deepItem, attempt: deepDk });
check("…rendered above „Weiter“ (btn-ink): „So steht es auf der Folie:“ and its element facts' words — no „Was fehlte“",
  drText.includes(`So steht es auf der Folie: „${RANG.anchor}“ Folie 14`) && drText.indexOf("Folie 14") < drText.indexOf("Weiter") && !drText.includes("Was fehlte")
  && /btn-ink/.test(String(weiter({ item: deepItem, attempt: deepDk })?.props.className)), drText);
const deepDone = (o: Partial<DeepGradeView>) => weiter({ item: deepItem, attempt: { ...deepDk, dontKnow: false, countsAs: "correct", deep: deepGrade({ verdict: "pass", ...o }) } });
check("…a deep pass earns the amber „Weiter“; one its second grading disputes does not (it counts for nothing)",
  /btn-primary/.test(String(deepDone({})?.props.className)) && /btn-ink/.test(String(deepDone({ audit: "disputed" })?.props.className)));
check("…labelled by the concept once graded", ofType(ConceptVerdict(vprops({ item: deepItem, attempt: { ...deepDk, label: { ...deepDk.label, concept: "Median" } } })), ConceptDeepResult)[0]?.props.label === "Median");

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall conceptui (results) checks passed");
