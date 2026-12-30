// @suite teamtranscribe
// Konzept-Lernen team engine — the transcript guard of P9d (live-run Must 1, Should 2, Should 8), pure (no database, no model; statistics only).
/*
 * The live P9b run accepted a transcriber reply whose twelve pages were another lecture's, invented
 * after a content-safety block. Pinned here without a database (the upload wiring:
 * tests/test-team-upload-transcripts.ts):
 *   §1 the guard: a page's transcript carries its own text layer's words (header, title) or fails;
 *      credits, links, function words and page numbers are no words to check; a short layer and an
 *      empty page pass unchecked; two failing pages reject the reply whole; only accepted pages
 *      leave `transcriptsOf` (by default, so no caller keeps a rejected one);
 *   §2 the re-read: a rejected or content-blocked part in groups of 3–4 pages, keyed `…:s<n>`,
 *      `split` (no `:r1`, no second split), a `:r1`'s narrowed input rebuilt; the block's error text;
 *   §3 a builder NOTE that doubts a transcript becomes a run warning (`transcriptWarningOf`);
 *   §4 coverage counts an accepted transcript's words (`transcriptWordsOf`, `computeCoverage`), a
 *      title counts once in `repeatSkips` and a picture-body page is never a repeat;
 *   §5 the pair: rule 7 always copies header and title, rule 4 keeps a free label out of the cells;
 *   §6 [P9e, third-run Must 5, Could 4] a page still failing after its group is read alone (a
 *      one-page slice, ≤ 6 per upload), an Abo call under the unread floor with no page that carried
 *      its layer words rejects every page, a skipped picture page keeps a transcript that says
 *      something (and joins the gap plan once its skip is lifted), the transcriber's own deadline
 *      and its timeout failing at once.
 */
// SECTIONS (grep "^// §"):
//   §1 the guard · §2 the re-read · §3 builder notes · §4 coverage and repeats · §5 the pair · §6 single reads, the floor, kept skips

import { CONCEPT_TRANSCRIBE } from "../src/lib/prompts/quiz-concept-transcribe.prompt";
import { IMAGE_TEXT_MARK, applyTranscripts } from "../src/lib/concepts/concept-anchor";
import { GROUP, narrowKey } from "../src/lib/concepts/concept-team-dag";
import { CONTENT_MIN_WORDS, computeCoverage, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { repeatSkips } from "../src/lib/concepts/concept-reader-upload";
import {
  RETRANSCRIBE_PAGES_PER_CALL, SINGLE_PAGE_REREADS_MAX, SKIPPED_TRANSCRIPT_MIN_WORDS, TRANSCRIBE_PRIORITY, TRANSCRIPT_GUARD, TRANSCRIPT_UNREAD, callUnread,
  checkTranscripts, contentWordsOf, isContentBlock, isSinglePageKey, keepsSkippedTranscript, markUnread, planRetranscribeTasks, planSinglePageTasks,
  replyRejected, singlePageKey, singleReadsLeft, splitTranscribeKey, transcribeKey, transcriptPartOf, transcriptWarningOf, transcriptWordsOf,
  transcriptsOf, unreadFloor, type TranscriberReply, type TranscriberTaskInput,
} from "../src/lib/concepts/concept-transcribe";
import type { TaskRecord } from "../src/lib/concepts/concept-team-types";
import { transcriberIO } from "../src/lib/quiz/team-transcribe-io";
import { TEAM_TASK_ERRORS, TRANSCRIBER_DEADLINE_MS, classifyFailure, failureAction, roleDeadlineMs } from "../src/lib/concepts/concept-team-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const SRC = "src-statistik";
const HEADER = "Statistik I – Deskriptive Statistik";

/** Three picture-body pages of a statistics deck: the text layer holds the running header and the
 *  title, the picture the body. `faithful` copies header and title first (rule 7), `other` is the
 *  body of another lecture's slide. */
const PAGES = [
  { page: 5, title: "Streuungsmaße", faithful: [HEADER, "Streuungsmaße", "- Spannweite", "- Varianz"], other: ["Regressionsgerade", "- Steigung b", "- Achsenabschnitt a"] },
  { page: 6, title: "Boxplot und Ausreißer", faithful: [HEADER, "Boxplot und Ausreißer", "Median | 42", "Whisker"], other: ["Residuen", "- beobachtet minus vorhergesagt"] },
  { page: 7, title: "Histogramm der Lernzeiten", faithful: [HEADER, "Histogramm der Lernzeiten", "Stunden pro Woche"], other: ["Bestimmtheitsmaß R^2", "- erklärte Varianz"] },
];
const layers = new Map(PAGES.map((p) => [p.page, `${HEADER}\n${p.title}\n${p.page}`]));
const input: TranscriberTaskInput = { uploadId: "up-1", sourceId: SRC, pages: PAGES.map((p) => p.page), part: 0, parts: 1 };
const reply = (pick: (p: (typeof PAGES)[number]) => string[]): TranscriberReply => ({ pages: PAGES.map((p) => ({ page: p.page, lines: pick(p) })) });
const task = (i: TranscriberTaskInput & { onlyKeys?: string[] }, key = transcribeKey(SRC, 0)): TaskRecord<TranscriberTaskInput> => ({
  id: `t-${key}`, runId: "up-1", userId: "u1", key, role: "transcriber", tier: "pro", groupKey: GROUP.read, priorityClass: 1, priority: TRANSCRIBE_PRIORITY,
  status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 1, parkCount: 0, input: i, output: null, parsed: null, reducedAt: null,
  laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
});

// §1 the guard
console.log("the guard: a transcript carries its own page's words");
{
  const good = checkTranscripts(input, reply((p) => p.faithful), layers);
  check("a faithful reply (header and title copied first): every page accepted, all its layer words carried",
    eq(good.map((c) => [c.page, c.accepted, c.reason]), [[5, true, "text_layer 3/3"], [6, true, "text_layer 4/4"], [7, true, "text_layer 4/4"]]), good);
  const invented = checkTranscripts(input, reply((p) => p.other), layers);
  check("a reply without its pages' titles („Streuungsmaße“) and header: every page fails, the reply is rejected",
    invented.every((c) => !c.accepted && c.reason.startsWith("text_layer_missing 0/")) && replyRejected(invented), invented);
  const one = checkTranscripts(input, reply((p) => (p.page === 6 ? p.other : p.faithful)), layers);
  check("one failing page: that page alone is rejected, the reply stands",
    eq(one.map((c) => c.accepted), [true, false, true]) && !replyRejected(one) && one[1].reason === "text_layer_missing 0/4", one);
  const two = checkTranscripts(input, reply((p) => (p.page === 7 ? p.faithful : p.other)), layers);
  check(`${TRANSCRIPT_GUARD.rejectReplyFrom} failing pages reject the whole reply — the faithful page too (reply_rejected)`,
    two.every((c) => !c.accepted) && two[2].reason === "reply_rejected 2" && replyRejected(two), two);
  const half = checkTranscripts({ ...input, pages: [5] }, { pages: [{ page: 5, lines: [HEADER] }] }, layers);
  check(`the share is ≥ ${TRANSCRIPT_GUARD.minShare} of the layer's content words: the header alone carries 2 of 3`, half[0].accepted && half[0].reason === "text_layer 2/3", half);
  const footer = new Map([[5, `${HEADER}\nStreuungsmaße\nProf. Dr. Beispiel · Wintersemester · Hochschule Musterstadt · Methodenlehre`]]);
  const opening = checkTranscripts({ ...input, pages: [5] }, { pages: [{ page: 5, lines: PAGES[0].faithful }] }, footer);
  const openingOther = checkTranscripts({ ...input, pages: [5] }, { pages: [{ page: 5, lines: PAGES[0].other }] }, footer);
  check("a footer in the text layer the transcript leaves out (rule 7 lets it): header and title carried, accepted by its opening lines; another page's text still fails",
    opening[0].accepted && opening[0].reason === "text_layer_opening 3/3" && !openingOther[0].accepted && openingOther[0].reason === "text_layer_missing 0/9", [opening, openingOther]);
  const words = contentWordsOf("Quelle: https://www.example.org/statistik\nwww.lehrbuch.de/kapitel-3.html\nDie Varianz und der Median, 2. Auflage\n12");
  check("content words: no credit line, no link or file name, no function word, no bare number",
    eq([...words].sort(), ["auflage", "median", "varianz"]), [...words]);
  const short = checkTranscripts({ ...input, pages: [9, 10] }, { pages: [{ page: 9, lines: ["Säulendiagramm"] }, { page: 10, lines: [] }] },
    new Map([[9, "Übung\n9"], [10, "Aufgaben\n10"]]));
  check(`a layer with fewer than ${TRANSCRIPT_GUARD.minLayerWords} content words is not checked; a page with nothing printed („TEXT: -“) passes empty`,
    eq(short.map((c) => [c.accepted, c.reason]), [[true, "text_layer_short 1"], [true, "empty"]]), short);
  // Review P9D-PQ-3: rule 7 copies header and title always — „TEXT: -“ on a page whose layer opens with them is a page not read.
  const unread = checkTranscripts(input, { pages: PAGES.map((p) => ({ page: p.page, lines: p.page === 5 ? p.faithful : [] })) }, layers);
  check("„TEXT: -“ on a page whose header and title hold ≥ 3 content words fails (empty_unread); two such pages reject the reply, so the part is read again",
    eq(unread.map((c) => [c.page, c.accepted, c.reason]), [[5, false, "reply_rejected 2"], [6, false, "empty_unread 4"], [7, false, "empty_unread 4"]]) && replyRejected(unread), unread);
  const shared = checkTranscripts({ ...input, pages: [5] }, { pages: [{ page: 5, lines: ["Die Regression und der Rest"] }] }, new Map([[5, "Die Streuung und der Mittelwert der Daten"]]));
  check("function words shared by chance carry nothing", !shared[0].accepted && shared[0].reason === "text_layer_missing 0/3", shared);
  const kept = transcriptsOf(input, reply((p) => (p.page === 6 ? p.other : p.faithful)), layers);
  check("transcriptsOf keeps only accepted pages (guarded by default), their layer lines dropped as before",
    eq(kept.map((t) => [t.page, t.lines]), [[5, ["- Spannweite", "- Varianz"]], [7, ["Stunden pro Woche"]]]), kept);
  check("…an invented reply keeps nothing; explicit checks decide (all accepted → all kept)",
    transcriptsOf(input, reply((p) => p.other), layers).length === 0
    && transcriptsOf(input, reply((p) => p.other), layers, PAGES.map((p) => ({ page: p.page, accepted: true, reason: "test" }))).length === 3);
  const joined = applyTranscripts(PAGES.map((p) => ({ sourceId: SRC, page: p.page, text: `${HEADER}\n${p.title}`, tableText: "", figureHeavy: false, textless: false })),
    transcriptsOf(input, reply((p) => (p.page === 6 ? p.other : p.faithful)), layers));
  check("only accepted transcripts reach applyTranscripts: the rejected page keeps its own text", !joined[1].text.includes(IMAGE_TEXT_MARK) && joined[0].text.includes(IMAGE_TEXT_MARK));
  const dup = checkTranscripts(input, { pages: [{ page: 5, lines: PAGES[0].faithful }, { page: 5, lines: ["anders"] }, { page: 30, lines: ["fremd"] }] }, layers);
  check("one verdict per asked page (its first block); an unasked page gets none", eq(dup.map((c) => [c.page, c.accepted]), [[5, true]]), dup);
}

// §2 the re-read
console.log("the re-read of a rejected or blocked part");
{
  const twelve = Array.from({ length: 12 }, (_, i) => 31 + i);
  const t = task({ ...input, pages: twelve });
  const groups = planRetranscribeTasks(t, twelve);
  check(`groups of ${RETRANSCRIBE_PAGES_PER_CALL} at most (12 → 4 + 4 + 4, 10 → 4 + 3 + 3), keyed …:s<n>`,
    eq(groups.map((g) => [g.key, g.input.pages.length]), [0, 1, 2].map((n) => [`${transcribeKey(SRC, 0)}:s${n}`, 4]))
    && eq(planRetranscribeTasks(t, twelve.slice(0, 10)).map((g) => g.input.pages.length), [4, 3, 3]) && splitTranscribeKey("k", 2) === "k:s2");
  check("each group: role transcriber, the task's tier, group read, class and priority; its input split, part of parts kept",
    groups.every((g) => g.role === "transcriber" && g.tier === "pro" && g.groupKey === GROUP.read && g.priority === TRANSCRIBE_PRIORITY && g.priorityClass === 1
      && g.input.split === true && g.input.part === 0 && g.input.parts === 1 && g.input.sourceId === SRC && g.input.uploadId === "up-1"), groups[0]);
  const r1 = task({ ...input, pages: [33, 35, 40], onlyKeys: ["33", "35", "40"] }, `${transcribeKey(SRC, 0)}:r1`);
  const fromR1 = planRetranscribeTasks(r1, [33, 35, 40, 50]);
  check("a :r1's groups: keyed …:r1:s0, its onlyKeys never carried over, a page it did not ask left out",
    eq(fromR1.map((g) => [g.key, g.input.pages]), [[`${transcribeKey(SRC, 0)}:r1:s0`, [33, 35, 40]]]) && !("onlyKeys" in fromR1[0].input), fromR1);
  check("a group is read once: no second split, no :r1 (its missing pages stay figure pages)",
    planRetranscribeTasks(task({ ...input, split: true }), [5, 6]).length === 0 && transcriberIO.narrow?.(task({ ...input, split: true }), ["6"]) === null
    && transcriberIO.narrow?.(task(input), ["6"])?.key === transcribeKey(SRC, 0) && narrowKey(transcribeKey(SRC, 0)) !== null);
  check("nothing to re-read: no group", planRetranscribeTasks(t, []).length === 0);
  const live = "Gemini-Abo konnte \"concept_team_transcriber\" nicht bedienen — Grund: subscription call failed (Antigravity CLI error: agent executor error: generating and executing: Your previous response was blocked by content safety filters: The generated content was filtered because it may contain material )";
  check("the content-safety block of the live run is recognised (and SAFETY, RECITATION, PROHIBITED_CONTENT); a timeout or an outage is not",
    isContentBlock(live) && isContentBlock("finishReason: SAFETY") && isContentBlock("candidate blocked: RECITATION") && isContentBlock("PROHIBITED_CONTENT")
    && !isContentBlock("transcriber down") && !isContentBlock("Resource has been exhausted (429)") && !isContentBlock(null));
}

// §3 builder notes
console.log("a builder NOTE that doubts a transcript becomes a run warning");
{
  const ocr = transcriptWarningOf("Der eingelesene Text (OCR) gehört offenbar zu einem anderen Kapitel (Regression statt Streuung).");
  check("OCR / „eingelesen“: a warning quoting the note", !!ocr && ocr.startsWith("a builder doubts a transcript: „Der eingelesene Text (OCR)") && ocr.endsWith("“"), ocr);
  check("„Text passt nicht“, „die Abschrift stimmt nicht“, an English note: warnings too",
    !!transcriptWarningOf("Der Text passt nicht zur Folie über den Median.") && !!transcriptWarningOf("Die Abschrift der Tabelle stimmt nicht mit der Folie überein.")
    && !!transcriptWarningOf("The transcript does not match the slide on variance.") && !!transcriptWarningOf("The text read from the picture belongs to another slide."));
  check("an ordinary NOTE, an empty one: none",
    transcriptWarningOf("Weitere Eigenschaften (Form, Lage) passen in keine Facette und wurden weggelassen.") === null && transcriptWarningOf("") === null
    && transcriptWarningOf(null) === null && transcriptWarningOf("Die Folie nennt keine Formel.") === null);
  const long = transcriptWarningOf(`OCR: ${"sehr lange Notiz über die Streuung ".repeat(12)}`) ?? "";
  check("a long NOTE is cut to 160 characters", long.includes("…“") && long.length < 220, long.length);
}

// §4 coverage and repeats
console.log("coverage counts an accepted transcript; a title counts once in repeatSkips");
{
  const lines = Array.from({ length: 6 }, (_, i) => `Messwert ${i + 1} liegt über dem Median der Stichprobe`);
  const [withT] = applyTranscripts([{ sourceId: SRC, page: 5, text: `${HEADER}\nStreuungsmaße`, tableText: "", figureHeavy: false, textless: false }], [{ sourceId: SRC, page: 5, lines }]);
  const [markFirst] = applyTranscripts([{ sourceId: SRC, page: 6, text: "", tableText: "", figureHeavy: false, textless: true }], [{ sourceId: SRC, page: 6, lines }]);
  check("transcriptWordsOf: the words below the mark only (as the extraction counts), 0 without a transcript, a mark on the first line too",
    transcriptWordsOf(withT.text) === 48 && transcriptWordsOf(`${HEADER}\nStreuungsmaße`) === 0 && transcriptWordsOf(markFirst.text) === 48 && transcriptWordsOf("") === 0,
    [transcriptWordsOf(withT.text), transcriptWordsOf(markFirst.text)]);
  const page = (n: number, text: string, words: number, o: Partial<KnowledgePage> = {}): KnowledgePage =>
    ({ sourceId: SRC, page: n, title: "", text, tableText: "", figureHeavy: false, textless: false, words, ...o });
  const pages = [page(5, withT.text, 5), page(6, markFirst.text, 0, { textless: true }), page(7, `${HEADER}\nHistogramm`, 5), page(8, "x ".repeat(CONTENT_MIN_WORDS), CONTENT_MIN_WORDS)];
  const cov = computeCoverage(pages, [], [], []);
  check(`a picture page counts by its accepted transcript's words (≥ ${CONTENT_MIN_WORDS}), a textless one too; one without stays out`,
    cov.contentPages === 3 && cov.transcriptPages === 2 && eq(cov.uncovered.map((p) => p.page), [5, 6, 8]) && eq(cov.gapCalls, [cov.uncovered]), cov);
  check("…a trusted skip without a transcript stays out", eq(computeCoverage(pages, [], [], [{ sourceId: SRC, page: 8 }]).uncovered.map((p) => p.page), [5, 6]));
  const title = "Streuungsmaße der Stichprobe im Überblick";
  const same = (n: number, o: Partial<KnowledgePage> = {}) => page(n, `${HEADER}\n${title}`, 10, { title, ...o });
  const warnings: string[] = [];
  check("a title the text already holds counts once: header + title (10 words) never reach the 12 of a repeat",
    repeatSkips([same(2), same(3)], [{ sourceId: SRC, page: 2, reason: "Bild" }], warnings).length === 0 && !warnings.length);
  const outline = "Gliederung\nLagemaße und Streuungsmaße\nKorrelation und Regression\nDer t-Test für zwei Gruppen";
  const again = repeatSkips([page(1, outline, 14, { title: "Gliederung" }), page(9, outline, 14, { title: "Gliederung" }), page(10, outline, 14, { title: "Gliederung", pictureBody: true })],
    [{ sourceId: SRC, page: 1, reason: "Gliederung" }], warnings);
  check("the outline shown again is still a repeat; a picture-body page with the same text layer never is (its picture says what it says)",
    eq(again.map((s) => [s.page, s.reason]), [[9, "Wiederholung von S. 1"]]), again);
}

// §5 the pair
console.log("the pair: header and title always copied, a free label on a line of its own");
{
  check("DE rule 7: header and title always, as the first lines — code checks the page by them",
    /7\. KOPF, TITEL UND WAS WEGBLEIBT\. Die Kopfzeile und den Titel der Folie schreibst du immer ab, als erste Zeilen/.test(CONCEPT_TRANSCRIBE.de)
    && CONCEPT_TRANSCRIBE.de.includes("an ihnen erkennt Code, dass die Abschrift zu ihrer Seite gehört") && !CONCEPT_TRANSCRIBE.de.includes("darfst du mitschreiben — Code streicht"));
  check("EN rule 7: the same, in meaning",
    /7\. HEADER, TITLE AND WHAT STAYS OUT\. The slide's header line and its title you always copy, as the first lines/.test(CONCEPT_TRANSCRIBE.en)
    && CONCEPT_TRANSCRIBE.en.includes("by them code knows the transcript belongs to its page") && !CONCEPT_TRANSCRIBE.en.includes("You may copy the slide's header and footer lines"));
  check("rule 4 in both halves: a free label beside a table stands on its own line after it, never in a cell",
    CONCEPT_TRANSCRIBE.de.includes("steht auf einer eigenen Zeile direkt nach der Tabelle — nie in einer Zelle, nie zwischen zwei Tabellenzeilen")
    && CONCEPT_TRANSCRIBE.en.includes("stands on a line of its own right after the table — never in a cell, never between two table rows"));
}

// §6 single reads, the floor, kept skips
console.log("[P9e] single-page reads, the unread floor, the transcript of a skipped page");
{
  const group = task({ ...input, pages: [46, 49, 50, 52], part: 1, parts: 2, split: true }, `${transcribeKey(SRC, 1)}:s1`);
  const singles = planSinglePageTasks(group, [49, 46, 52, 50, 49, 77], 3);
  check("a group's failing pages: ONE read each, keyed …:s1:p<page>, in the caller's order, asked pages once, at most `left`",
    eq(singles.map((t) => [t.key, t.input.pages]), [[`${transcribeKey(SRC, 1)}:s1:p49`, [49]], [`${transcribeKey(SRC, 1)}:s1:p46`, [46]], [`${transcribeKey(SRC, 1)}:s1:p52`, [52]]]), singles.map((t) => t.key));
  check("…each a task of its own: role, tier, group read, class and priority of its group; its input one page, split and single (its PDF is a one-page slice)",
    singles.every((t) => t.role === "transcriber" && t.tier === "pro" && t.groupKey === GROUP.read && t.priority === TRANSCRIBE_PRIORITY && t.priorityClass === 1
      && t.input.split === true && t.input.single === true && t.input.part === 1 && t.input.parts === 2 && t.input.pages.length === 1), singles[0]);
  const single = task({ ...singles[0].input }, singles[0].key);
  check("a single read is the last: no further single read, no group, no :r1",
    planSinglePageTasks(single, [49], 6).length === 0 && planRetranscribeTasks(single, [49]).length === 0 && transcriberIO.narrow?.(single, ["49"]) === null);
  check("a part's page the guard rejected alone may be read alone too (…:0:p6)", planSinglePageTasks(task(input), [6], 6)[0]?.key === `${transcribeKey(SRC, 0)}:p6`);
  const keys = [transcribeKey(SRC, 0), `${transcribeKey(SRC, 1)}:s0`, `${transcribeKey(SRC, 1)}:s0:p42`, `${transcribeKey(SRC, 1)}:s0:p43`, `${transcribeKey(SRC, 1)}:s1:p46`];
  check(`at most ${SINGLE_PAGE_REREADS_MAX} single reads per upload: the other tasks' count, never the task's own (a second reduce plans the same keys)`,
    singleReadsLeft(group, keys) === SINGLE_PAGE_REREADS_MAX - 2 && singleReadsLeft({ key: transcribeKey(SRC, 9) }, keys) === SINGLE_PAGE_REREADS_MAX - 3
    && singleReadsLeft(group, Array.from({ length: 9 }, (_, i) => `x:s0:p${i + 1}`)) === 0 && isSinglePageKey(singlePageKey("t:1:s1", 49)) && !isSinglePageKey("transcribe:src:1:s1"));

  // The third run's numbers: part 0 25,983 tokens for 12 pages, groups 17,155 for 4 and 15,924 for 3; the invented group 7,952 for 4.
  const abo = (inputTokens: number) => ({ provider: "abo", inputTokens });
  const invented = checkTranscripts(input, reply((p) => p.other), layers);
  const faithful = checkTranscripts(input, reply((p) => p.faithful), layers);
  check(`the floor: the prompt (${TRANSCRIPT_UNREAD.promptTokens}) plus ${TRANSCRIPT_UNREAD.pageTokens} a page — the live counts read, the invented group's does not`,
    unreadFloor(4) === 11_000 && unreadFloor(12) === 17_000 && 25_983 >= unreadFloor(12) && 17_155 >= unreadFloor(4) && 15_924 >= unreadFloor(3) && 7_952 < unreadFloor(4));
  check("an Abo call under the floor with no page that carried its layer words read nothing",
    callUnread(invented, abo(7_952), 4) && callUnread([{ page: 9, accepted: true, reason: "text_layer_short 1" }, { page: 10, accepted: true, reason: "empty" }], abo(8_100), 2));
  check("…one page with its own header and title shows the attachment was read, whatever the count; a count above the floor reads",
    !callUnread(faithful, abo(7_952), 3) && !callUnread(invented, abo(12_000), 3));
  check("only an Abo count that includes the Abo's prompt is judged: the API's, the scripted stand-in's (~3k, its request text alone), none",
    !callUnread(invented, { provider: "api", inputTokens: 2_000 }, 3) && !callUnread(invented, abo(3_100), 3) && !callUnread(invented, null, 3)
    && !callUnread(invented, { provider: "abo" }, 3));
  const unread = markUnread([{ page: 9, accepted: true, reason: "text_layer_short 1" }, { page: 10, accepted: true, reason: "empty" }], 8_100, 2);
  check("an unread call: every page rejected (`unread n/floor`), and two or more reject the reply whole",
    eq(unread.map((c) => [c.page, c.accepted, c.reason]), [[9, false, "unread 8100/9500"], [10, false, "unread 8100/9500"]]) && replyRejected(unread), unread);

  const lines = ["Streuungsmaße im Überblick: Spannweite, Varianz und Standardabweichung", "Die Spannweite reagiert stark auf einzelne Ausreißer der Stichprobe",
    "Der Interquartilsabstand bleibt robust gegenüber extremen Messwerten"];
  const [long] = applyTranscripts([{ sourceId: SRC, page: 5, text: `${HEADER}\nStreuungsmaße`, tableText: "", figureHeavy: false, textless: false }], [{ sourceId: SRC, page: 5, lines }]);
  const [short] = applyTranscripts([{ sourceId: SRC, page: 6, text: HEADER, tableText: "", figureHeavy: false, textless: false }], [{ sourceId: SRC, page: 6, lines: ["Streuung der Werte"] }]);
  check(`a skipped picture page keeps a transcript of ≥ ${SKIPPED_TRANSCRIPT_MIN_WORDS} content words („Streuungsmaße“); a short one, or none, is dropped`,
    keepsSkippedTranscript(long.text) && !keepsSkippedTranscript(short.text) && !keepsSkippedTranscript(`${HEADER}\nStreuungsmaße`)
    && transcriptPartOf(long.text) === lines.join("\n") && transcriptPartOf(HEADER) === "", contentWordsOf(transcriptPartOf(long.text)).size);
  const page = (n: number, text: string, words: number): KnowledgePage => ({ sourceId: SRC, page: n, title: "", text, tableText: "", figureHeavy: false, textless: false, words });
  const rich = applyTranscripts([page(5, `${HEADER}\nStreuungsmaße`, 6)], [{ sourceId: SRC, page: 5, lines: [...lines, ...lines.map((l) => `${l} (Wiederholung)`)] }])[0];
  check("…its skip lifted (the store's `dropSkippedTranscripts`), the page is an ordinary content page: uncovered, it joins the gap plan",
    eq(computeCoverage([rich], [], [], []).gapCalls, [[{ sourceId: SRC, page: 5 }]]));

  check("Could 4 (re-based 2026-10-15, owner 2026-10-19): the transcriber's deadline is the 20 min ceiling, above run 12's largest transcript at today's Abo speed (61.9k tokens ÷ 127 tok/s ≈ 487 s), in whole minutes",
    roleDeadlineMs("transcriber") === TRANSCRIBER_DEADLINE_MS && TRANSCRIBER_DEADLINE_MS === 1_200_000 && TRANSCRIBER_DEADLINE_MS > 487_000 && TRANSCRIBER_DEADLINE_MS % 60_000 === 0);
  const t1 = { attempts: 1, maxAttempts: 3, parkCount: 0 };
  const late = failureAction(classifyFailure(new Error("Antigravity CLI timed out after 5 min")), { ...t1, role: "transcriber" }, 0);
  check("…a transcriber that times out fails at once (its pages are read in groups, never resent whole); another role still retries",
    late.kind === "fail" && late.error === TEAM_TASK_ERRORS.readTimeout && failureAction("timeout", { ...t1, role: "builder" }, 0).kind === "retry", late);
}

if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
console.log("\nteamtranscribe (guard): all checks passed");
