// @suite teamtranscribe
// Konzept-Lernen team engine — the transcriber of picture-body pages and the knowledge tiers of P9b, pure (no database, no model; statistics only).
/*
 * Decisions (b) and (c) of the Hämatologie review (2026-09-29), pinned without a database:
 *   §1 the contract: role `transcriber` (pro, blueprint, phase read, degrades, concept_transcribe +
 *      concept_grounding, metered as concept_team_transcriber) and KNOWLEDGE_PRO_TIERS / knowledgeTier;
 *   §2 the tasks: key `transcribe:<sourceId>:<part>`, ONE call per source up to
 *      team.transcribePagesPerCall pages, balanced parts above, group read, right behind the Reader,
 *      the group closure of an upload start that carries them;
 *   §3 compose: MODULE, ATTACHED_PAGES, the data line, the cut PDF of exactly the asked pages, the
 *      pair texts as the system, the reminder of a total miss and of a `:r1`;
 *   §4 parse and narrow: good, positional, decorated, repeated, unasked, cut-off and `:r1` replies,
 *      „nothing printed“, the prompt's own example parses, the one `:r1` asks only what is missing;
 *   §5 what code keeps: text-layer lines, the slide number and illegible-only lines dropped, the
 *      slide's structures kept verbatim, illegible marks counted, replies merged first-wins, and
 *      the kept transcripts are what `concept-anchor.ts › applyTranscripts` joins to their pages;
 *   §6 the scripted fake answers the new role by its meter label.
 */
// SECTIONS (grep "^// §"):
//   §1 contract · §2 tasks · §3 compose · §4 parse and narrow · §5 transcripts · §6 the scripted fake

import { CONCEPT_TRANSCRIBE } from "../src/lib/prompts/quiz-concept-transcribe.prompt";
import { CONCEPT_BUILD } from "../src/lib/prompts/quiz-concept-build.prompt";
import { CONCEPT_VERIFY } from "../src/lib/prompts/quiz-concept-verify.prompt";
import { CONCEPT_GROUNDING } from "../src/lib/prompts/quiz-concept-grounding.prompt";
import { CONCEPT_TEAM_DATA } from "../src/lib/prompts/quiz-concept-team-data.prompt";
import { CONCEPT_TEAM_RETRY } from "../src/lib/prompts/quiz-concept-team-retry.prompt";
import { KNOWLEDGE_PRO_TIERS, PRIORITY_CLASS, ROLE_STATIC, TEAM_ROLES, knowledgeTier } from "../src/lib/concepts/concept-team-contract";
import { CONCEPT_METER_LABELS } from "../src/lib/concepts/concept-contract";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { ANCHOR_MAX_WORDS, IMAGE_TEXT_MARK, applyTranscripts, ownText, type TranscriptOfPage } from "../src/lib/concepts/concept-anchor";
import { GROUP, UPLOAD_PRIORITY, groupClosureViolations, narrowKey, uploadStart } from "../src/lib/concepts/concept-team-dag";
import {
  ILLEGIBLE_MARKS, TRANSCRIBE_PRIORITY, hasIllegible, illegibleCount, mergeTranscripts, planTranscribeTasks, transcribeKey, transcribeParts,
  transcriptLines, transcriptText, transcriptsOf, untranscribed, type TranscriberTaskInput,
} from "../src/lib/concepts/concept-transcribe";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord, TeamCall } from "../src/lib/concepts/concept-team-types";
import { parseTranscriberReply, transcriberIO } from "../src/lib/quiz/team-transcribe-io";
import { scriptedGenerate } from "../src/lib/team/team-fake";
import { GOOD_REPLY, KEPT_LINES, PICTURE_PAGES, RUNNING_HEADER, transcriberReply } from "./team-transcribe-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const first = (s: string) => s.split("\n")[0];
const fill = (t: string, vars: Record<string, string | number>) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t);
const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : `[pdf ${p.inlineData.mimeType} ${p.inlineData.data}]`));
const SRC = "src-statistik";

async function main() {
  // §1 contract
  console.log("the contract: role transcriber and KNOWLEDGE_PRO_TIERS");
  {
    const t = ROLE_STATIC.transcriber;
    check("transcriber: pro through blueprint, phase read, degrades (its pages stay figure pages), 3 attempts",
      t.tier === "pro" && t.stepKey === "blueprint" && t.phase === "read" && t.onFail === "degrade" && t.maxAttempts === 3 && t.p95Ms > t.p50Ms);
    check("its prompt keys: concept_transcribe, then concept_grounding (a knowledge role, no concept_language)",
      eq(t.promptKeys, ["concept_transcribe", "concept_grounding"]));
    check("its meter label is its own and a real label", t.meterLabel === "concept_team_transcriber" && (CONCEPT_METER_LABELS as readonly string[]).includes(t.meterLabel)
      && TEAM_ROLES.filter((r) => ROLE_STATIC[r].meterLabel === t.meterLabel).length === 1);
    check("decision (c): verifier and construct builder on pro, one constant", KNOWLEDGE_PRO_TIERS.verifier && KNOWLEDGE_PRO_TIERS.constructBuilder
      && knowledgeTier("verifier") === "pro" && knowledgeTier("constructBuilder") === "pro" && ROLE_STATIC.verifier.tier === knowledgeTier("verifier")
      && ROLE_STATIC.verifier.stepKey === "blueprint");
  }

  // §2 tasks
  console.log("tasks: key, one call per source, balanced parts, group read");
  {
    const per = CONCEPT_POLICY.team.transcribePagesPerCall;
    const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);
    check("the key is transcribe:<sourceId>:<part>; its :r1 is the narrow key", transcribeKey(SRC, 0) === `transcribe:${SRC}:0` && narrowKey(transcribeKey(SRC, 1)) === `transcribe:${SRC}:1:r1`);
    check(`${per} pages per call is the policy's (12)`, per === 12);
    check("up to 12 pages: ONE call; pages sorted, repeated and impossible ones dropped",
      eq(transcribeParts([9, 4, 4, 12, 0, -3, 2.5]), [[4, 9, 12]]) && transcribeParts(range(12)).length === 1 && eq(transcribeParts([]), []));
    check("above 12: balanced parts (13 → 7 + 6, 25 → 9 + 8 + 8), none over 12",
      eq(transcribeParts(range(13)).map((p) => p.length), [7, 6]) && eq(transcribeParts(range(25)).map((p) => p.length), [9, 8, 8])
      && transcribeParts(range(40)).every((p) => p.length <= per) && transcribeParts(range(40)).flat().length === 40);
    const plan = planTranscribeTasks("up-1", [{ sourceId: SRC, pages: [9, 4, 12] }, { sourceId: "src-leer", pages: [] }, { sourceId: "src-lang", pages: range(14, 20) }]);
    check("one task per source part; a source without picture-body pages gets none",
      eq(plan.map((t) => t.key), [transcribeKey(SRC, 0), transcribeKey("src-lang", 0), transcribeKey("src-lang", 1)]));
    check("role transcriber, group read, class uploadFirst, right below the Reader and above every builder, no deps",
      plan.every((t) => t.role === "transcriber" && t.groupKey === GROUP.read && t.priorityClass === PRIORITY_CLASS.uploadFirst && t.priority === TRANSCRIBE_PRIORITY && !t.deps)
      && TRANSCRIBE_PRIORITY === UPLOAD_PRIORITY.reader - 1 && TRANSCRIBE_PRIORITY > UPLOAD_PRIORITY.builder);
    check("the input: upload, source, pages, part of parts (refs only)",
      eq(plan[0].input, { uploadId: "up-1", sourceId: SRC, pages: [4, 9, 12], part: 0, parts: 1 } satisfies TranscriberTaskInput)
      && eq(plan.slice(1).map((t) => [t.input.part, t.input.parts, t.input.pages.length]), [[0, 2, 7], [1, 2, 7]]));
    const imp = planTranscribeTasks("up-2", [{ sourceId: SRC, pages: [3] }], { priorityClass: PRIORITY_CLASS.backfill, priority: -30, perCall: 1 });
    check("an import passes its own class and priority", imp[0].priorityClass === PRIORITY_CLASS.backfill && imp[0].priority === -30);
    const start = [...uploadStart({ uploadId: "up-1", sources: [{ sourceId: SRC, pageCount: 20 }] }), ...plan];
    const nodes = start.map((t) => ({ key: t.key, groupKey: t.groupKey ?? null, deps: t.deps ?? [], createdBy: null }));
    check("an upload start that carries them keeps its group closure (c1 waits for them as for the Reader)", groupClosureViolations(nodes).length === 0, groupClosureViolations(nodes));
  }

  // §3 compose
  console.log("compose: the call of one task");
  const run: RunRecord = {
    id: "up-1", userId: "u1", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "M3 Statistik",
    priorityClass: 1, callCap: 40, callCount: 0, input: {},
  };
  const task = (input: TranscriberTaskInput & { onlyKeys?: string[] }, key = transcribeKey(SRC, 0)): TaskRecord<TranscriberTaskInput> => ({
    id: `t-${key}`, runId: run.id, userId: "u1", key, role: "transcriber", tier: null, groupKey: GROUP.read, priorityClass: 1, priority: TRANSCRIBE_PRIORITY,
    status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null,
    laneId: null, avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
  });
  const cut: { sourceId: string; pages: readonly number[] | undefined }[] = [];
  const ctx = (o: Partial<ComposeContext> = {}): ComposeContext => ({
    userId: "u1", language: "german", now: new Date("2026-10-14T08:00:00Z"), run,
    pdf: async (sourceId, pages) => { cut.push({ sourceId, pages }); return Buffer.from(`cut:${sourceId}:${(pages ?? []).join(",")}`); },
    pageTexts: async () => { throw new Error("the transcriber reads no page text"); },
    formatReminder: false, onlyKeys: null, coalesced: null, ...o,
  });
  const input: TranscriberTaskInput = { uploadId: "up-1", sourceId: SRC, pages: [12, 4, 9], part: 0, parts: 1 };
  {
    const call = await transcriberIO.compose(ctx(), task(input));
    const parts = texts(call);
    const dataPage = fill(first(CONCEPT_TEAM_DATA.de), { LABEL: /page=([^|\n]+)/.exec(CONCEPT_TEAM_DATA.de)?.[1].trim() ?? "?" });
    check("the system: concept_transcribe, then concept_grounding, {ANCHOR_MAX_WORDS} filled",
      call.request.config.systemInstruction === fill(`${CONCEPT_TRANSCRIBE.de.trim()}\n\n${CONCEPT_GROUNDING.de.trim()}`, { ANCHOR_MAX_WORDS, LANGUAGE: "Deutsch" }));
    check("the user turn: MODULE and ATTACHED_PAGES (ascending), the page data line, the cut PDF — nothing else",
      eq(parts, ["MODULE: M3 Statistik\nATTACHED_PAGES: 4, 9, 12", dataPage, `[pdf application/pdf ${Buffer.from(`cut:${SRC}:4,9,12`).toString("base64")}]`]), parts);
    check("the PDF is cut to exactly the asked pages of the task's source, in that order", eq(cut.at(-1), { sourceId: SRC, pages: [4, 9, 12] }));
    check("no call-local keys: the pages are the keys", call.keyMap === undefined);
    const en = await transcriberIO.compose(ctx({ language: "english" }), task(input));
    check("EN: the EN halves", en.request.config.systemInstruction.startsWith(CONCEPT_TRANSCRIBE.en.trim()) && en.request.config.systemInstruction.includes(first(CONCEPT_GROUNDING.en)));
    const all = /ALL: (.+)/.exec(CONCEPT_TEAM_RETRY.de)?.[1] ?? "?";
    const miss = texts(await transcriberIO.compose(ctx({ formatReminder: true }), task(input)));
    check("after a total miss: the same parts, then the reminder for every TRANSCRIPT block",
      miss.length === 4 && miss[3] === fill(first(CONCEPT_TEAM_RETRY.de), { BLOCK: "TRANSCRIPT", MISSING_KEYS: all }));
    const r1 = texts(await transcriberIO.compose(ctx({ onlyKeys: ["9"] }), task({ ...input, pages: [9], onlyKeys: ["9"] }, `${transcribeKey(SRC, 0)}:r1`)));
    check("a :r1 shows only its pages and names them", r1[0] === "MODULE: M3 Statistik\nATTACHED_PAGES: 9" && r1[3] === fill(first(CONCEPT_TEAM_RETRY.de), { BLOCK: "TRANSCRIPT", MISSING_KEYS: "9" }));
    const noModule = texts(await transcriberIO.compose(ctx({ run: { ...run, subjectMain: null } }), task(input)));
    check("no subject: MODULE „-“", noModule[0].startsWith("MODULE: -\n"));
    let refused = false;
    try { await transcriberIO.compose(ctx(), task({ ...input, pages: [0] })); } catch { refused = true; }
    check("a task without a real page refuses to compose", refused);
  }

  // §4 parse and narrow
  console.log("parse and narrow");
  {
    const good = parseTranscriberReply(GOOD_REPLY, input);
    check("a good reply: every asked page, lines as written, „TEXT: -“ = nothing printed, not truncated",
      good.ok && !good.truncated && good.missingKeys.length === 0 && !good.warnings.length
      && eq(good.value.pages.map((p) => [p.page, p.lines.length]), [[4, 9], [9, 7], [12, 0]])
      && eq(good.value.pages[0].lines, PICTURE_PAGES[0].lines), good.warnings);
    const pos = parseTranscriberReply(transcriberReply(PICTURE_PAGES, { label: (_, i) => String(i + 1) }), input);
    check("PAGE as positions of the attached PDF (1, 2, 3): mapped through ATTACHED_PAGES, with a warning",
      pos.ok && eq(pos.value.pages.map((p) => p.page), [4, 9, 12]) && pos.warnings.some((w) => w.includes("positions")));
    const both = parseTranscriberReply(transcriberReply(PICTURE_PAGES, { label: (p, i) => `${i + 1} (Dateiseite ${p})` }), input);
    check("„1 (Dateiseite 4)“: the asked page wins over the position", eq(both.value.pages.map((p) => p.page), [4, 9, 12]) && !both.warnings.some((w) => w.includes("positions")));
    // P9b review: positions that happen to equal an asked page (2 of pages 2, 4, 9) are positions too — ALL mapped, never some.
    const low = [2, 4, 9].map((page) => ({ page, lines: [`Text der Dateiseite ${page}`] }));
    const overlap = parseTranscriberReply(transcriberReply(low, { label: (_, i) => String(i + 1) }), { pages: [2, 4, 9] } as TranscriberTaskInput);
    check("positions 1, 2, 3 for pages 2, 4, 9: every block mapped, each page keeps its own words, none missing",
      eq(overlap.value.pages.map((p) => [p.page, p.lines[0]]), low.map((p) => [p.page, p.lines[0]])) && overlap.missingKeys.length === 0, overlap);
    const fileOnly = parseTranscriberReply(transcriberReply(low.slice(0, 1)), { pages: [2, 4, 9] } as TranscriberTaskInput);
    check("…a lone block PAGE 2 names the asked file page 2 (no position without a page outside the asked ones)",
      eq(fileOnly.value.pages.map((p) => p.page), [2]) && !fileOnly.warnings.some((w) => w.includes("positions")), fileOnly);
    const decorated = parseTranscriberReply([
      "Hier ist die Abschrift:", "```", "===TRANSCRIPT_START===", "**PAGE:** 9", "**TEXT:**", "Häufigkeit", "***", "50  ", "", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "PAGE: 12", "TEXT: (kein Text)", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "PAGE: 4", "TEXT:", "Streuungsmaße", "===TRANSCRIPT_END===", "===SUMMARY_START===", "PAGES: 3", "===SUMMARY_END===", "```",
    ].join("\n"), input);
    check("decorated labels, Markdown leftovers, trailing blanks and a bracketed „kein Text“ read right; pages in order",
      eq(decorated.value.pages, [{ page: 4, lines: ["Streuungsmaße"] }, { page: 9, lines: ["Häufigkeit", "50"] }, { page: 12, lines: [] }]) && !decorated.truncated, decorated.value);
    const messy = parseTranscriberReply([
      "===TRANSCRIPT_START===", "PAGE: 9", "TEXT:", "Häufigkeit", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "PAGE: 9", "TEXT:", "doppelt", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "PAGE: 30", "TEXT:", "fremde Seite", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "PAGE: 12", "===TRANSCRIPT_END===",
      "===TRANSCRIPT_START===", "TEXT:", "ohne Seite", "===TRANSCRIPT_END===",
      "===SUMMARY_START===", "PAGES: 5", "===SUMMARY_END===",
    ].join("\n"), input);
    check("a repeated page keeps its first block; an unasked page, a block without TEXT or PAGE is dropped; the SUMMARY count is advisory",
      eq(messy.value.pages, [{ page: 9, lines: ["Häufigkeit"] }]) && eq(messy.missingKeys, ["4", "12"]) && messy.warnings.length === 5 && !messy.truncated, messy.warnings);
    const cutOff = parseTranscriberReply(GOOD_REPLY.slice(0, GOOD_REPLY.indexOf("PAGE: 12")), input);
    check("cut off inside a block: truncated, the finished pages kept, the rest missing",
      cutOff.ok && cutOff.truncated && eq(cutOff.value.pages.map((p) => p.page), [4, 9]) && eq(cutOff.missingKeys, ["12"]));
    const noSum = parseTranscriberReply(transcriberReply(PICTURE_PAGES.slice(0, 1), { summary: false }), input);
    check("no SUMMARY where one is owed: truncated", noSum.truncated && eq(noSum.missingKeys, ["9", "12"]));
    const r1Input = { ...input, pages: [9], onlyKeys: ["9"] };
    const r1 = parseTranscriberReply(transcriberReply([PICTURE_PAGES[1]], { summary: false }), r1Input);
    check("a :r1 answers its pages only: no SUMMARY owed, nothing else missing", r1.ok && !r1.truncated && r1.missingKeys.length === 0 && r1.value.pages[0].page === 9);
    const junk = parseTranscriberReply("Ich kann das Bild nicht sehen.", input);
    check("prose without a block: not ok (the executor asks once more), never a raw-text fallback", !junk.ok && junk.value.pages.length === 0 && eq(junk.missingKeys, ["4", "9", "12"]));
    for (const lang of ["de", "en"] as const) {
      const ex = parseTranscriberReply(CONCEPT_TRANSCRIBE[lang], { pages: [14, 15] });
      check(`the ${lang.toUpperCase()} pair's own example is a valid reply (14: six lines ending in the illegible mark, 15: none); the template block is dropped`,
        eq(ex.value.pages.map((p) => [p.page, p.lines.length]), [[14, 6], [15, 0]]) && hasIllegible(ex.value.pages[0].lines[5]) && ex.warnings.some((w) => w.includes("without PAGE")), ex);
    }
    check("the illegible marks are the pairs' words", CONCEPT_TRANSCRIBE.de.includes(`„${ILLEGIBLE_MARKS[0]}“`) && CONCEPT_TRANSCRIBE.en.includes(`“${ILLEGIBLE_MARKS[1]}”`));
    check("…and the builder's and the verifier's, both halves, beside the transcript's mark IMAGE_TEXT_MARK (their rules 10 and 9 point at it)",
      [CONCEPT_BUILD, CONCEPT_VERIFY].every((p) => p.de.includes(IMAGE_TEXT_MARK) && p.en.includes(IMAGE_TEXT_MARK) && p.de.includes(ILLEGIBLE_MARKS[0]) && p.en.includes(ILLEGIBLE_MARKS[1])));
    const t0 = task(input);
    const narrowed = transcriberIO.narrow?.(t0, ["12", "4"]);
    check("narrow: the same task for the missing pages only (key, role, group, class, priority kept)",
      !!narrowed && narrowed.key === t0.key && narrowed.role === "transcriber" && narrowed.groupKey === GROUP.read && narrowed.priority === TRANSCRIBE_PRIORITY
      && eq(narrowed.input.pages, [4, 12]) && narrowed.input.sourceId === SRC, narrowed);
    check("narrow: nothing asked is missing → no :r1", transcriberIO.narrow?.(t0, ["30"]) === null && transcriberIO.narrow?.(t0, []) === null);
    check("parse through the IO reads the task's input", eq(transcriberIO.parse(GOOD_REPLY, t0).value, good.value));
  }

  // §5 transcripts
  console.log("what code keeps of a transcript");
  {
    const reply = parseTranscriberReply(GOOD_REPLY, input).value;
    const layers = new Map(PICTURE_PAGES.map((p) => [p.page, `${p.layer}\n${p.label}`]));
    const kept = transcriptsOf(input, reply, layers);
    check("the running header and the slide number (in the layer) are dropped; everything the picture prints stays, verbatim and in order — "
      + "the lead-in with its subject, the wrapped line, the one-word list lines, the hedge in its clause, table rows, axis ticks",
      eq(Object.fromEntries(kept.map((t) => [t.page, t.lines])), KEPT_LINES), kept);
    check("illegible marks counted per page; a page without writing has no lines", eq(kept.map((t) => [t.page, t.illegible]), [[4, 0], [9, 1], [12, 0]]) && kept[2].lines.length === 0);
    check("text-layer lines compare normalised (case, bullet, dash, umlauts); lines of only illegible marks and code fences go",
      eq(transcriptLines([`• ${RUNNING_HEADER.toUpperCase().replace("–", "-")}`, "[unlesbar] | [illegible]", "```", "  Spannweite   robust ", "Varianz"], `${RUNNING_HEADER}\nVarianz`), ["Spannweite robust"]));
    check("illegibleCount / hasIllegible read both marks", illegibleCount("a [unlesbar] b [Illegible] c") === 2 && hasIllegible("x [ unlesbar ]") && !hasIllegible("unlesbar"));
    check("a page the task did not ask for is left out", transcriptsOf({ sourceId: SRC, pages: [4] }, reply, layers).length === 1);
    const main = transcriptsOf(input, { pages: reply.pages.filter((p) => p.page !== 12) }, layers);
    const again = transcriptsOf({ ...input, pages: [12, 9] }, { pages: [{ page: 12, lines: ["Boxplot"] }, { page: 9, lines: ["anders gelesen"] }] }, layers);
    const merged = mergeTranscripts(main, again);
    check("merge: first reply wins per page, a :r1 fills only the gap; pages in order",
      eq(merged.map((t) => [t.page, t.lines[0] ?? null]), [[4, "Streuungsmaße"], [9, "Maß | Formel | robust gegen Ausreißer"], [12, "Boxplot"]]));
    check("untranscribed: the asked pages no transcript covers stay on the figure path", eq(untranscribed(input, main), [12]) && eq(untranscribed(input, merged), []));
    check("transcriptText: one line per line", transcriptText({ lines: ["a", "b"] }) === "a\nb" && transcriptText({ lines: [] }) === "");
    // The seam to the page side: what code keeps is what `concept-anchor.ts › applyTranscripts` takes.
    const asPages: TranscriptOfPage[] = kept;
    const pages = PICTURE_PAGES.map((p) => ({ sourceId: SRC, page: p.page, text: p.layer, tableText: "", figureHeavy: true, textless: false }));
    const joined = applyTranscripts(pages, asPages);
    check("the kept transcripts join their pages after the page's own text (applyTranscripts); a page without writing stays as it was",
      joined[0].text.startsWith(`${PICTURE_PAGES[0].layer}\n`) && joined[0].text.endsWith(KEPT_LINES[4].join("\n")) && ownText(joined[0].text) === PICTURE_PAGES[0].layer
      && joined[2] === pages[2], joined[0].text);
  }

  // §6 the scripted fake
  console.log("the scripted fake answers the transcriber by its meter label");
  {
    const gen = scriptedGenerate({ "transcriber:default": GOOD_REPLY });
    const call: TeamCall = {
      model: "gemini-cli-pro-latest", request: { contents: [{ role: "user", parts: [{ text: "ATTACHED_PAGES: 4, 9, 12" }] }], config: { systemInstruction: "x" } },
      stepLabel: ROLE_STATIC.transcriber.meterLabel, userId: "u1", language: "german", loginId: null, timeoutMin: 10, avoidLoginId: null,
      throwIfCancelled: async () => undefined, onSpend: () => undefined, progress: () => undefined,
    };
    const reply = await gen(call);
    check("role transcriber, its reply, served on the requested pro model",
      reply.text === GOOD_REPLY && gen.calls[0]?.role === "transcriber" && gen.calls[0]?.key === "transcriber:default" && reply.served?.served === "gemini-cli-pro-latest");
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nteamtranscribe: all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
