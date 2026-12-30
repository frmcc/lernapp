// @suite conceptattach
// Kontrollfragen and seminar slides attached to a team lecture, part 3 — the attach run's call and reply, pure: a stub
// context and stub reads, no database, no model; statistics only (root rule 12).
/*
 * npm run test:conceptattach — parts 1 and 2: tests/test-concept-attach.ts, tests/test-concept-attach-2.ts. This file:
 *   §5 the attach reader (`src/lib/quiz/team-attach-io.ts › composeAttach`, `› parseAttachReply`): MODULE, KIND and
 *      TOPICS; the U lines; the file's PAGE blocks first, then the SLIDE D blocks in code order (a later upload with its
 *      VL); pages without text left out; one command line, the file first, and its warning — the worst case (a full
 *      file, every unit, the later uploads' slides, dense multi-byte text) under `AGY_ARG_MAX_BYTES` as agy gets it,
 *      slides numbered without a gap; the keyMap; the system from
 *      the pair files; the parse reads fields by name, takes handles, drops a block without its text, warns a SUMMARY
 *      that miscounts, marks a cut reply truncated; the run's two tasks, its two passes (`concept-attach.ts ›
 *      attachStart`, owner B1), and their group closure (`concept-team-shapes.ts › templateShape`); pass 2 lists the UNITS
 *      in reverse, all else of its call byte-identical; a composed call's handles resolve through `verifyAttach`.
 */
// SECTIONS (grep "^  // §"):
//   §5 the attach reader

import {
  ATTACH_KEY, ATTACH_LATER_UPLOADS, ATTACH_PAGES_MAX, ATTACH_PASS_KEYS, ATTACH_PRIORITY, ATTACH_SOURCE, ATTACH_UNITS_MAX, attachStart, verifyAttach,
} from "../src/lib/concepts/concept-attach";
import type { AttachComposeInput, AttachPage } from "../src/lib/concepts/concept-attach-store";
import { PRIORITY_CLASS } from "../src/lib/concepts/concept-team-contract";
import { groupClosureViolations } from "../src/lib/concepts/concept-team-dag";
import { templateShape } from "../src/lib/concepts/concept-team-shapes";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { TEAM_ARGV_MAX_BYTES } from "../src/lib/quiz/team-prompts";
import { toGeminiCliPayload } from "../src/lib/llm/gemini-cli-payload";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");

/* ── a statistics lecture, its later lecture and a Kontrollfragen sheet ───────────────────────────────────────────── */

const page = (n: number, text: string, more: Partial<AttachPage> = {}): AttachPage => ({ page: n, title: "", text, tableText: "", textless: false, ...more });
const SHEET: AttachPage[] = [
  page(1, "Kontrollfragen Statistik I\n1. Wodurch unterscheiden sich Median und arithmetisches Mittel?\n2. Ordnen Sie folgende Werte zu:\na) Spannweite\nb) Varianz"),
  page(2, "", { textless: true }),
  page(3, "3. Nur Übung: Berechnen Sie den Median der Werte 2, 4, 9.", { tableText: "Wert | 2 | 4 | 9" }),
];
/** The slides' text by source and page; "" = a page without text. */
const SLIDES: Record<string, Record<number, string>> = {
  s1: { 1: "Lagemaße im Überblick", 2: "", 3: "Der Median teilt die geordneten Werte in zwei Hälften." },
  s2: { 1: "Das arithmetische Mittel ist die Summe der Werte durch ihre Anzahl." },
  s9: { 1: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", 2: "Die Spannweite ist das Maximum minus das Minimum." },
};
const INPUT: AttachComposeInput = {
  kind: "kontrollfragen", name: "Kontrollfragen Statistik.pdf", subjectMain: "Statistik I", topics: ["Lagemaße", "Mittelwerte"], pages: SHEET,
  units: [{ id: "c-med", name: "Median", topic: "Lagemaße" }, { id: "c-mean", name: "Arithmetisches\nMittel", topic: "Mittelwerte" },
    { id: "c-var", name: "Varianz", topic: "VL 5 · Streuungsmaße" }],
  uploads: [
    { uploadId: "up-3", label: null, sources: [{ sourceId: "s1", pages: [1, 2, 3].map((p) => ({ page: p, title: p === 3 ? "Median" : "" })) }, { sourceId: "s2", pages: [{ page: 1, title: "" }] }] },
    { uploadId: "up-5", label: "5 · Streuungsmaße", sources: [{ sourceId: "s9", pages: [{ page: 1, title: "Varianz" }, { page: 2, title: "" }] }] },
  ],
};
const run = { id: "R1", userId: "u1", kind: "attach", status: "running", jobId: null, periodKey: "attach:a1:1", language: "german", subjectMain: "Statistik I", priorityClass: 1, callCap: 2, callCount: 1, input: {} } as RunRecord;
function ctxOf(language: "german" | "english" = "german", o: Partial<ComposeContext> = {}): ComposeContext & { asked: string[] } {
  const asked: string[] = [];
  return {
    userId: "u1", language, now: new Date("2026-10-28T09:00:00Z"), run, formatReminder: false, onlyKeys: null, coalesced: null, asked,
    pdf: async () => { throw new Error("no PDF in an attach call"); },
    pageTexts: async (sourceId, pages) => {
      asked.push(`${sourceId}:${pages.join(",")}`);
      return new Map(pages.map((p) => [p, { text: SLIDES[sourceId]?.[p] ?? "", tableText: "" }]));
    },
    ...o,
  };
}
const task = { id: "T1", runId: "R1", userId: "u1", key: ATTACH_KEY, role: "attach_reader", input: { attachmentId: "a1", gen: 1 } } as TaskRecord<{ attachmentId: string; gen: number }>;
const reads = (input: AttachComposeInput | null = INPUT) => ({ input: async () => input });
const textOf = (call: { request: { contents: { parts: ({ text: string } | object)[] }[] } }) =>
  call.request.contents[0].parts.map((p) => ("text" in p ? p.text : "")).join("\n");

async function main() {
  const { composeAttach, parseAttachReply } = await import("../src/lib/quiz/team-attach-io");

  // §5 the attach reader
  console.log("§5 the attach reader's call and reply");
  const ctx = ctxOf();
  const call = await composeAttach(ctx, task, reads());
  const parts = call.request.contents[0].parts.map((p) => ("text" in p ? p.text : ""));
  const text = textOf(call);
  check("MODULE, KIND and TOPICS lead the call (KIND in the call's language)",
    parts[0] === "MODULE: Statistik I\nKIND: Kontrollfragen\nTOPICS: Lagemaße | Mittelwerte" &&
    textOf(await composeAttach(ctxOf("english"), task, reads({ ...INPUT, kind: "seminar" }))).includes("KIND: Seminar") &&
    textOf(await composeAttach(ctxOf("english"), task, reads())).includes("KIND: Check questions"), parts[0]);
  check("the UNITS list: one line per unit in the store's order, U numbered by code, a name on one line",
    parts[1].includes("<<<UNITS>>>\nU1 · Median · Lagemaße\nU2 · Arithmetisches Mittel · Mittelwerte\nU3 · Varianz · VL 5 · Streuungsmaße\n<<<END UNITS>>>"), parts[1]);
  const at = (needle: string) => text.indexOf(needle);
  check("the file's pages with text come first (FILE its name), the blank page left out; then the slides in code order",
    at("<<<PAGE 1>>>") > at("<<<END UNITS>>>") && at("<<<PAGE 3>>>") > at("<<<PAGE 1>>>") && at("<<<PAGE 2>>>") < 0 &&
    text.includes("FILE: Kontrollfragen Statistik.pdf") && text.includes("TABLE:\nWert | 2 | 4 | 9") &&
    at("<<<SLIDE D1>>>") > at("<<<END PAGE 3>>>") && at("<<<SLIDE D2>>>") > at("<<<SLIDE D1>>>") && at("<<<SLIDE D5>>>") > at("<<<SLIDE D4>>>") && at("<<<SLIDE D6>>>") < 0);
  check("keyMap: U → concept id, D → source|page, a slide without text skipped (s1 p. 2), every file of every upload in order",
    eq(call.keyMap, { U1: "c-med", U2: "c-mean", U3: "c-var", D1: "s1|1", D2: "s1|3", D3: "s2|1", D4: "s9|1", D5: "s9|2" }) &&
    eq(ctx.asked, ["s1:1,2,3", "s2:1", "s9:1,2"]), call.keyMap);
  check("a slide block: TITLE when it has one, TEXT, and VL for a later upload only",
    text.includes("<<<SLIDE D2>>>\nTITLE: Median\nTEXT:\nDer Median teilt") && text.includes("<<<SLIDE D4>>>\nTITLE: Varianz\nTEXT:\nDie Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\nVL: 5 · Streuungsmaße\n<<<END SLIDE D4>>>") &&
    !/<<<SLIDE D[123]>>>[^<]*VL:/.test(text));
  check("every block behind its data line; the system: concept_attach + concept_grounding, filled, German",
    (text.match(/Das Folgende ist der Folientext/g) ?? []).length === 7 && text.includes("Das Folgende ist die Liste der neuen Konzepte") &&
    call.request.config.systemInstruction.startsWith("Du bist Prüfungsdidaktiker") && call.request.config.systemInstruction.includes("QUELLENBINDUNG") &&
    !/\{[A-Z_]+\}/.test(call.request.config.systemInstruction) && call.warnings.length === 0 && call.promptHash.length === 16);
  const reminded = textOf(await composeAttach(ctxOf("german", { formatReminder: true }), task, reads()));
  check("the second call after a total miss appends the format reminder naming SUMMARY", reminded.length > text.length && reminded.slice(text.length).includes("SUMMARY"));
  const big = "Mittelwert ".repeat(Math.ceil(TEAM_ARGV_MAX_BYTES / 22));
  const capped = await composeAttach(ctxOf(), task, reads({ ...INPUT, pages: [page(1, big), page(2, big), page(3, "Spannweite und Varianz")] }));
  check("one command line: once a page would pass it nothing more is sent — the file first, its later pages and every slide left out, warned",
    textOf(capped).includes("<<<PAGE 1>>>") && !textOf(capped).includes("<<<PAGE 2>>>") && !textOf(capped).includes("<<<PAGE 3>>>") && !textOf(capped).includes("<<<SLIDE") &&
    eq(Object.keys(capped.keyMap ?? {}), ["U1", "U2", "U3"]) && eq(capped.warnings, [`8 page(s) left out: the call stays under ${TEAM_ARGV_MAX_BYTES} bytes, one command line`]), capped.warnings);
  {
    // The provider's modules load the database client (never queried here).
    const { AGY_ARG_MAX_BYTES, agyPromptRefusal } = await import("../src/lib/llm/gemini-cli-process");
    const { NO_SHELL_NOTE, agyPromptOf } = await import("../src/lib/llm/gemini-cli-agent");
    /** agy's ONE argument on the worst attempt: a retry after a denied shell tool repeats the note as the last part. */
    const argvOf = (c: ComposedCall) => {
      const [turn] = c.request.contents;
      return agyPromptOf(toGeminiCliPayload({ ...c.request, contents: [{ ...turn, parts: [...turn.parts, { text: NO_SHELL_NOTE }] }] })!);
    };
    /** ~3,400 characters of a statistics script, every line multi-byte (², −, ∑, σ, μ, ö: 2–3 bytes each). */
    const dense = (n: number) => Array.from({ length: 22 }, (_, i) =>
      `${n}.${i + 1} Für große n gilt s² → σ², der Standardfehler σ/√n schrumpft; ∑(xᵢ − x̄) = 0, Größe und Streuung ±2σ.`).join("\n");
    const slides = (id: string) => ({ sourceId: id, pages: Array.from({ length: 60 }, (_, i) => ({ page: i + 1, title: `Folie ${i + 1}` })) });
    const UPLOADS = [
      { uploadId: "up-3", label: null, sources: [slides("w3")] },
      ...Array.from({ length: ATTACH_LATER_UPLOADS }, (_, i) => ({ uploadId: `up-${4 + i}`, label: `${4 + i} · Inferenzstatistik`, sources: [slides(`w${4 + i}`)] })),
    ];
    const units = Array.from({ length: ATTACH_UNITS_MAX }, (_, i) => ({ id: `c-${i}`, name: `Konfidenzintervall für den Erwartungswert μ, Fall ${i + 1}`, topic: `VL ${3 + (i % 3)} · Schätzen und Testen` }));
    const denseCtx = (o: Partial<ComposeContext> = {}) => ctxOf("german", { pageTexts: async (_s, pages) => new Map(pages.map((p) => [p, { text: dense(p), tableText: "" }])), ...o });
    const full: AttachComposeInput = { ...INPUT, units, uploads: UPLOADS, pages: Array.from({ length: ATTACH_PAGES_MAX }, (_, i) => page(i + 1, dense(i + 1))) };
    for (const [label, o] of [["plain", {}], ["with the format reminder", { formatReminder: true }]] as const) {
      const worst = await composeAttach(denseCtx(o), task, reads(full));
      const argv = argvOf(worst);
      const kept = [...textOf(worst).matchAll(/<<<PAGE (\d+)>>>/g)].map((m) => Number(m[1]));
      check(`the worst case, ${label}: ${ATTACH_PAGES_MAX} dense pages, ${ATTACH_UNITS_MAX} units, ${1 + ATTACH_LATER_UPLOADS} uploads of slides — the argument stays under AGY_ARG_MAX_BYTES and Linux does not refuse it`,
        Buffer.byteLength(argv) < AGY_ARG_MAX_BYTES && agyPromptRefusal(argv, "linux") === null && argv.length < Buffer.byteLength(argv), Buffer.byteLength(argv));
      check(`the worst case, ${label}: the file's first pages in order, no slide, every left-out page counted`,
        kept.length > 5 && eq(kept, kept.map((_, i) => i + 1)) && !textOf(worst).includes("<<<SLIDE") && Object.keys(worst.keyMap ?? {}).length === ATTACH_UNITS_MAX &&
        eq(worst.warnings, [`${ATTACH_PAGES_MAX - kept.length + 60 * (1 + ATTACH_LATER_UPLOADS)} page(s) left out: the call stays under ${TEAM_ARGV_MAX_BYTES} bytes, one command line`]), worst.warnings);
    }
    const short = await composeAttach(denseCtx(), task, reads({ ...full, pages: SHEET }));
    const handles = [...textOf(short).matchAll(/<<<SLIDE (D\d+)>>>/g)].map((m) => m[1]);
    check("a short file, dense slides: the slides that fit numbered D1…Dn without a gap, each in the keyMap, the rest warned",
      handles.length > 5 && eq(handles, handles.map((_, i) => `D${i + 1}`)) && eq(Object.keys(short.keyMap ?? {}).filter((k) => k.startsWith("D")), handles) &&
      short.keyMap?.[handles.at(-1)!] === `w3|${handles.length}` && Buffer.byteLength(argvOf(short)) < AGY_ARG_MAX_BYTES &&
      eq(short.warnings, [`${60 * (1 + ATTACH_LATER_UPLOADS) - handles.length} page(s) left out: the call stays under ${TEAM_ARGV_MAX_BYTES} bytes, one command line`]), short.warnings);
  }
  let threw = "";
  try { await composeAttach(ctx, task, reads(null)); } catch (e) { threw = (e as Error).message; }
  check("an attachment gone (or without a lecture) throws before any text is sent", threw.includes("a1"), threw);

  const reply = [
    "Hier die Zuordnung:",
    B("QUESTION", "UNITS: U1, U2", "SLIDES: D2, D3, D2", "QUESTION: Wodurch unterscheiden sich Median und arithmetisches Mittel?", "NO: 1.", "PAGE: S. 1", "MARKER: -", "SOLUTION_PAGE: -"),
    B("QUESTION", "NO: 2", "PAGE: 1", "QUESTION: Ordnen Sie folgende Werte zu:", "MARKER: -", "SOLUTION_PAGE: 3", "SLIDES: -", "UNITS: -"),
    B("PART", "OF: 2)", "LABEL: Spannweite", "SLIDES: D5, d4, D44444", "UNITS: U3"),
    B("PART", "OF: 2", "LABEL:", "SLIDES: D4"),
    B("QUESTION", "NO: 3", "PAGE: 3", "QUESTION: Berechnen Sie den Median der Werte 2, 4, 9.", "MARKER: Nur Übung", "SOLUTION_PAGE: -", "SLIDES: D2", "UNITS: U1"),
    B("STATEMENT", "PAGE: 1", "QUOTE: „Der Median ist klausurrelevant.“", "SLIDES: -", "UNITS: U1"),
    B("EXTRA", "PAGE: 3", "TOPIC: Gewichtetes Mittel"),
    B("SUMMARY", "QUESTIONS: 3", "PARTS: 2", "STATEMENTS: 1", "EXTRAS: 1"),
  ].join("\n");
  const p = parseAttachReply(reply);
  const q1 = p.value.questions[0];
  check("the parse reads fields by name, not position; a printed „1.“ is NO 1; handles once each; „-“ is none",
    p.ok && !p.truncated && q1.no === "1" && q1.page === 1 && q1.text === "Wodurch unterscheiden sich Median und arithmetisches Mittel?" && q1.marker === "" &&
    q1.solutionPage === null && eq(q1.slides, ["D2", "D3"]) && eq(q1.units, ["U1", "U2"]) && eq(p.value.questions[1].slides, []) && p.value.questions[1].solutionPage === 3, p.value.questions);
  check("a part: OF „2)“ is 2, only D<n>/U<n> tokens are handles (lower case and over four digits are none); a block without its text dropped, warned",
    eq(p.value.parts, [{ of: "2", label: "Spannweite", slides: ["D5"], units: ["U3"] }]) && p.warnings.includes("PART without LABEL dropped"), p.value.parts);
  check("MARKER, QUOTE (quotes kept for the check) and an EXTRA as written",
    p.value.questions[2].marker === "Nur Übung" && eq(p.value.statements, [{ page: 1, quote: "„Der Median ist klausurrelevant.“", slides: [], units: ["U1"] }]) &&
    eq(p.value.extras, [{ page: 3, topic: "Gewichtetes Mittel" }]));
  check("a SUMMARY that miscounts is warned (advisory), never trusted", p.warnings.includes("SUMMARY PARTS 2, parsed 1"), p.warnings);
  const none = parseAttachReply(B("SUMMARY", "QUESTIONS: 0", "PARTS: 0", "STATEMENTS: 0", "EXTRAS: 0"));
  const cut = parseAttachReply(`${B("QUESTION", "NO: 1", "QUESTION: Was ist der Median?")}\n===PART_START===\nOF: 1\nLABEL: Lage`);
  check("SUMMARY alone is an answer; a reply cut off is truncated (no SUMMARY, an open block) but usable; prose alone is a miss",
    none.ok && !none.truncated && eq(none.value, { questions: [], parts: [], statements: [], extras: [] }) &&
    cut.ok && cut.truncated && cut.warnings.includes("unclosed block: PART") && cut.warnings.includes("no SUMMARY block") &&
    !parseAttachReply("Die Fragen betreffen den Median.").ok, { none, cut });

  const start = attachStart({ attachmentId: "a1", gen: 2 });
  const passTask = (key: string, pass: number) => ({ key, role: "attach_reader", priorityClass: PRIORITY_CLASS.uploadFirst, priority: ATTACH_PRIORITY, input: { attachmentId: "a1", gen: 2, pass } });
  check("attachStart: exactly two attach_reader tasks (attach:map, attach:map:b), the same input but the pass, class uploadFirst, before the readers, no deps, no group",
    eq(ATTACH_PASS_KEYS, [ATTACH_KEY, "attach:map:b"]) && eq(start, [passTask("attach:map", 1), passTask("attach:map:b", 2)]));
  check("the attach template keeps group closure", groupClosureViolations(templateShape("attach")).length === 0 && templateShape("attach").length === 2);
  const second = await composeAttach(ctx, { ...task, key: "attach:map:b", input: { attachmentId: "a1", gen: 1, pass: 2 } } as TaskRecord<{ attachmentId: string; gen: number }>, reads());
  const parts2 = second.request.contents[0].parts.map((p) => ("text" in p ? p.text : ""));
  check("pass 2: the UNITS in reverse order (U numbered by code anew), every other part and the system byte-identical",
    parts2[1].includes("<<<UNITS>>>\nU1 · Varianz · VL 5 · Streuungsmaße\nU2 · Arithmetisches Mittel · Mittelwerte\nU3 · Median · Lagemaße\n<<<END UNITS>>>") &&
    eq({ ...second.keyMap }, { ...call.keyMap, U1: "c-var", U3: "c-med" }) && eq(parts2.filter((_, i) => i !== 1), parts.filter((_, i) => i !== 1)) &&
    second.request.config.systemInstruction === call.request.config.systemInstruction, { u: parts2[1], keyMap: second.keyMap });

  const verified = verifyAttach(p.value, {
    gen: 1, kind: "kontrollfragen", uploads: [{ uploadId: "up-3", sourceIds: ["s1", "s2"] }, { uploadId: "up-5", sourceIds: ["s9"] }],
    attachPages: SHEET.map((x) => ({ ...x, sourceId: ATTACH_SOURCE, figureHeavy: false, words: 9 })),
    slidePages: Object.entries(SLIDES).flatMap(([sourceId, pages]) => Object.entries(pages).map(([n, t]) => ({ sourceId, page: Number(n), title: "", text: t, tableText: "", figureHeavy: false, textless: !t, words: 9 }))),
    keyMap: call.keyMap ?? {},
  });
  const m = verified.mapping;
  check("a composed call's handles resolve through verifyAttach: slides and units by its keyMap, practice by the file, the later upload kept",
    eq(m.questions.map((q) => [q.key, q.practice, q.slides.map((s) => `${s.sourceId}|${s.page}`), q.units]), [
      ["K1", false, ["s1|3", "s2|1"], ["c-med", "c-mean"]], ["K2", false, [], []], ["K3", true, ["s1|3"], ["c-med"]]]) &&
    eq(m.questions[1].parts.map((x) => [x.label, x.slides, x.units]), [["Spannweite", [{ sourceId: "s9", page: 2 }], ["c-var"]]]) &&
    eq(m.uploads, ["up-3", "up-5"]) && m.extras.length === 0, { m, warnings: verified.warnings });

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptattach (3): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
