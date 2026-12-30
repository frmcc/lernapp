// @suite teamknowio
/**
 * The Reader of a Word file on one command line (2026-11-01; the composer's other pins: tests/test-team-knowledge-io.ts).
 * A .docx part goes inline, page by page, and agy takes a call's whole prompt as ONE argument that Linux refuses at
 * `src/lib/llm/gemini-cli-process.ts › AGY_ARG_MAX_BYTES`: a 30-page dense Word script (one part, ~3,300 characters a
 * page) composed past it, the reader failed as permanent and the upload with it. Fake reads and page texts, no database
 * query, no model; statistics only (root rule 12).
 *   §1 the dense script, plain and with the format reminder: the real argument (`gemini-cli-agent.ts › agyPromptOf` over
 *      `gemini-cli-payload.ts › toGeminiCliPayload`, the no-shell note repeated) stays under the cap; the first pages in
 *      order, PART and PAGE_INDEX ending at the last page sent (so LAST_PAGE_READ does), the rest warned — and the join's
 *      `rest` part (`concept-reader-reread.ts › readerRestRange`) reads the pages left out, whole;
 *   §2 a cut one page short of the file's end stops a page earlier (a LAST_PAGE_READ one short reads as the whole part),
 *      one short of a part that is not the file's last does not (the next part reads that page);
 *   §3 a short Word file: every page, PART unchanged, no warning;
 *   §4 [follow-up 56d1e31] a part that needs three or more command lines: the join (`concept-reader-reread.ts ›
 *      planRestParts`) plans rest part after rest part, each from the last one's LAST_PAGE_READ, until every page is read —
 *      one part and two parts of a file; at most `READER_RESTS_PER_PART` per part, and a reader that reads no page past its
 *      first plans none (no loop), the pages left warned. As built (56d1e31) the join planned one rest part per source.
 */
// SECTIONS (grep "^  // §"):
//   §1 the dense script · §2 one page short · §3 a short file · §4 three command lines and more

import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { ReaderPart, ReaderReply } from "../src/lib/concepts/concept-knowledge";
import { READER_RESTS_PER_PART, planRestParts, readerRestRange } from "../src/lib/concepts/concept-reader-reread";
import { readerParts } from "../src/lib/concepts/concept-team-dag";
import { toGeminiCliPayload } from "../src/lib/llm/gemini-cli-payload";
import { knowledgeIO, type ReaderTaskInput } from "../src/lib/quiz/team-knowledge-io";
import { retryPart } from "../src/lib/quiz/team-prompts";
import type { KnowledgeReads, PageMeta } from "../src/lib/quiz/team-knowledge-reads";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const bytes = (s: string) => Buffer.byteLength(s);
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** A dense script page of `lines` multi-byte lines (², −, ∑, σ, μ, ö, ß: 2–3 bytes each), ~155 characters a line. */
const DENSE = (n: number, lines: number) => [
  `Kapitel ${Math.ceil(n / 10)} · Seite ${n}: Schätzen und Testen`,
  ...Array.from({ length: lines }, (_, i) =>
    `${i + 1}. Die Stichprobenvarianz s² = (1/(n − 1)) · ∑(xᵢ − x̄)² schätzt σ² erwartungstreu; je größer n, desto näher liegt s an σ und x̄ an μ — Größenordnung ±2σ.`),
].join("\n");
const meta = (page: number): PageMeta => ({ sourceId: "D", page, label: null, title: `Seite ${page}`, words: 480, hasTable: false, figureHeavy: false, textless: false, pictureBody: false });
const reads = (pageCount: number): KnowledgeReads => ({
  sources: async (_u, ids) => ids.map((id) => ({ id, name: "Skript.docx", format: "docx", pageCount })),
  pages: async (_u, refs) => refs.filter((r) => r.page <= pageCount).map((r) => meta(r.page)),
  lecture: async () => ({ module: "M2 Statistik I", moduleCode: "M2", lectureTitle: "Schätzen und Testen", studentNote: "", existing: [] }),
  units: async () => { throw new Error("unused"); }, facts: async () => [], contrasts: async () => [], nodes: async () => [],
});
const run: RunRecord = { id: "R", userId: "U", kind: "upload", status: "running", jobId: null, periodKey: null, language: "german", subjectMain: "M2 Statistik I",
  priorityClass: 1, callCap: 40, callCount: 0, input: { kernCap: 3, t1Cap: 8 } };
const ctx = (lines: (page: number) => number, o: Partial<ComposeContext> = {}): ComposeContext => ({
  userId: "U", language: "german", now: new Date(0), run, formatReminder: false, onlyKeys: null, coalesced: null, pdf: async () => Buffer.from(""),
  pageTexts: async (_s, p) => new Map(p.map((n) => [n, { text: DENSE(n, lines(n)), tableText: "" }])), ...o,
});
const task = (input: ReaderTaskInput, key = `reader:${input.part - 1}`): TaskRecord<ReaderTaskInput> => ({
  id: "t", runId: "R", userId: "U", key, role: "reader", tier: null, groupKey: "read", priorityClass: 1, priority: 100,
  status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null,
  avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
});
const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : "[pdf]"));
const sent = (c: ComposedCall) => texts(c).flatMap((t) => [...t.matchAll(/^<<<PAGE (\d+)>>>$/gm)].map((m) => Number(m[1])));
const indexed = (c: ComposedCall) => [...(texts(c).find((t) => t.includes("<<<PAGE_INDEX>>>")) ?? "").matchAll(/^PAGE: (\d+)/gm)].map((m) => Number(m[1]));
const partOf = (c: ComposedCall) => /^PART: (.+)$/m.exec(texts(c)[0])?.[1];
const replyTo = (last: number): ReaderReply => ({ map: null, topics: [], units: [], figures: [], hints: [], lastPageRead: last });

/** The reader's call and what it logged. */
async function compose(pageCount: number, input: ReaderTaskInput, lines: (page: number) => number, o: Partial<ComposeContext> = {}, key?: string) {
  const logged: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { logged.push(a.join(" ")); };
  try {
    return { call: await knowledgeIO(reads(pageCount)).reader.compose(ctx(lines, o), task(input, key)), logged };
  } finally {
    console.warn = warn;
  }
}

async function main() {
  // The provider's modules load the database client (never queried here).
  const { AGY_ARG_MAX_BYTES, agyPromptRefusal } = await import("../src/lib/llm/gemini-cli-process");
  const { NO_SHELL_NOTE, agyPromptOf } = await import("../src/lib/llm/gemini-cli-agent");
  /** agy's ONE argument on the call's worst attempt: a retry after a denied shell tool repeats the note last. */
  const argvOf = (c: ComposedCall) => {
    const [turn] = c.request.contents;
    const payload = toGeminiCliPayload({ ...c.request, contents: [{ ...turn, parts: [...turn.parts, { text: NO_SHELL_NOTE }] }] });
    if (!payload) throw new Error("not CLI-servable");
    return agyPromptOf(payload);
  };
  const served = (c: ComposedCall) => bytes(argvOf(c)) < AGY_ARG_MAX_BYTES && agyPromptRefusal(argvOf(c), "linux") === null;
  const whole: ReaderTaskInput = { uploadId: "R", sourceId: "D", pages: [1, 30], part: 1, parts: 1, mode: "new" };

  // §1 the dense script
  console.log("§1 a dense 30-page Word script, one part");
  {
    check("the stub page is dense and multi-byte: > 3,300 characters, more bytes than characters", DENSE(1, 21).length > 3_300 && bytes(DENSE(1, 21)) > DENSE(1, 21).length * 1.05, DENSE(1, 21).length);
    for (const [label, o] of [["plain", {}], ["with the format reminder", { formatReminder: true }]] as const) {
      const { call, logged } = await compose(30, whole, () => 21, o);
      const pages = sent(call), k = pages.length;
      check(`${label}: the argument stays under AGY_ARG_MAX_BYTES and Linux does not refuse it`, served(call), bytes(argvOf(call)));
      check(`${label}: the first pages in order, not all of them`, k >= 10 && k < 30 && eq(pages, range(1, k)), pages.slice(-3));
      check(`${label}: PART and PAGE_INDEX end at the last page sent`, partOf(call) === `1–${k} / 30` && eq(indexed(call), range(1, k)), [partOf(call), indexed(call).at(-1)]);
      check(`${label}: the pages left out are logged by count`, logged.length === 1 && logged[0].startsWith("[team] reader reader:0: ") && logged[0].includes(`${30 - k} page(s) left out`), logged);
      if (label === "with the format reminder") check(`${label}: the reminder stays the last part`, texts(call).at(-1) === retryPart("UNIT", null, "german"));
      const rest = readerRestRange({ key: "reader:0", sourceId: "D", pages: whole.pages, reply: replyTo(k) }, 30);
      check(`${label}: a reply read to its last page leaves the rest to the join's rest part`, eq(rest, [k, 30]), rest);
      if (!rest) continue;
      const { call: restCall, logged: restLogged } = await compose(30, { ...whole, pages: rest, mode: "rest" }, () => 21, o);
      check(`${label}: the rest part reads every page left out, under the cap, no warning`, eq(sent(restCall), range(k, 30)) && partOf(restCall) === `${k}–30 / 30`
        && served(restCall) && restLogged.length === 0, [sent(restCall), restLogged]);
    }
  }

  // §2 one page short
  console.log("§2 a cut one page short of the end");
  {
    // 29 pages fit, the 30th (a long table of formulas) does not.
    const heavy = (n: number) => (n === 30 ? 48 : 17);
    const { call: mid } = await compose(31, whole, heavy);
    check("(the same part of a 31-page file: 29 pages fit — the cut is one short)", eq(sent(mid), range(1, 29)) && partOf(mid) === "1–29 / 31", sent(mid).at(-1));
    const { call, logged } = await compose(30, whole, heavy);
    check("the file's last part stops two pages short, so LAST_PAGE_READ leaves a rest part", eq(sent(call), range(1, 28)) && partOf(call) === "1–28 / 30" && served(call)
      && eq(readerRestRange({ key: "reader:0", sourceId: "D", pages: whole.pages, reply: replyTo(28) }, 30), [28, 30]) && logged.some((l) => l.includes("2 page(s) left out")), [sent(call).at(-1), logged]);
    const first: ReaderTaskInput = { uploadId: "R", sourceId: "D", pages: [1, 31], part: 1, parts: 2, mode: "new" };
    const { call: p1 } = await compose(60, first, (n) => (n === 31 ? 48 : 16));
    check("a part before the file's last stops one short (the next part, 31–60, starts on that page)", eq(sent(p1), range(1, 30)) && partOf(p1) === "1–30 / 60" && served(p1), sent(p1).at(-1));
  }

  // §3 a short file
  console.log("§3 a short Word file");
  {
    const { call, logged } = await compose(4, { ...whole, pages: [1, 4] }, () => 21);
    check("every page, PART as the part, no warning", eq(sent(call), [1, 2, 3, 4]) && partOf(call) === "1–4 / 4" && eq(indexed(call), [1, 2, 3, 4]) && logged.length === 0, logged);
  }

  // §4 three command lines and more
  console.log("§4 a part that needs three or more command lines");
  {
    type Part = ReaderPart & { input: ReaderTaskInput };
    /** Every reader call of one Word file as the join schedules them: its numbered parts (`readerParts`), then the rest parts
     *  `planRestParts` plans, each reply's LAST_PAGE_READ the last page sent (PART ends there) — until it plans none. */
    const readAll = async (pageCount: number, lines: (page: number) => number) => {
      const numbered = readerParts(pageCount);
      let queue = numbered.map((pages, i) => ({ key: `reader:${i}`, input: { uploadId: "R", sourceId: "D", pages, part: i, parts: numbered.length, mode: "new" } as ReaderTaskInput }));
      const parts: Part[] = [], calls: { key: string; pages: number[]; served: boolean }[] = [];
      for (let round = 0; round < 12; round++) {
        for (const t of queue) {
          const { call } = await compose(pageCount, t.input, lines, {}, t.key);
          calls.push({ key: t.key, pages: sent(call), served: served(call) });
          parts.push({ key: t.key, sourceId: "D", pages: t.input.pages, reply: replyTo(sent(call).at(-1) ?? t.input.pages[0]), input: t.input });
        }
        const plan = planRestParts(parts, parts.map((p) => p.key), new Map([["D", pageCount]]));
        queue = plan.rests.map((r) => ({ key: r.key, input: { ...r.part.input, pages: r.pages, mode: "rest" as const } }));
        if (!queue.length) return { calls, warnings: plan.warnings };
      }
      throw new Error("the join kept planning rest parts");
    };
    const covered = (calls: { pages: number[] }[]) => [...new Set(calls.flatMap((c) => c.pages))].sort((a, b) => a - b);
    const chained = (calls: { pages: number[] }[]) => calls.every((c, i) => i === 0 || c.pages[0] === calls[i - 1].pages.at(-1));

    // 40 lines a page (~7,300 bytes): 13 pages a call — 1–13, 13–25, 25–30.
    const three = await readAll(30, () => 40);
    check("a 30-page part at 13 pages a call: three calls, each under the cap, each from the last one's LAST_PAGE_READ",
      three.calls.length === 3 && three.calls.every((c) => c.served) && chained(three.calls), three.calls.map((c) => `${c.key}:${c.pages[0]}–${c.pages.at(-1)}`));
    check("…keyed by code: the source's first rest part, then one keyed by its first page", eq(three.calls.map((c) => c.key), ["reader:0", "reader:rest:D", `reader:rest:D:${three.calls[2]?.pages[0]}`]), three.calls.map((c) => c.key));
    check("…every page read, no page warned", eq(covered(three.calls), range(1, 30)) && three.warnings.length === 0, { missing: range(1, 30).filter((n) => !covered(three.calls).includes(n)), warnings: three.warnings });

    // 60 lines a page (~11,000 bytes): 9 pages a call — four calls, the most rest parts a part gets.
    const four = await readAll(30, () => 60);
    check(`a 30-page part at 9 pages a call: ${1 + READER_RESTS_PER_PART} calls, every page read, nothing warned`,
      four.calls.length === 1 + READER_RESTS_PER_PART && four.calls.every((c) => c.served) && chained(four.calls) && eq(covered(four.calls), range(1, 30)) && four.warnings.length === 0,
      { calls: four.calls.map((c) => `${c.key}:${c.pages[0]}–${c.pages.at(-1)}`), warnings: four.warnings });

    // Two numbered parts (1–31, 31–60), each short: each gets its own chain.
    const two = await readAll(60, () => 40);
    check("a 60-page file in two parts: both parts' rest parts, every page read, nothing warned, every call under the cap",
      eq(covered(two.calls), range(1, 60)) && two.warnings.length === 0 && two.calls.every((c) => c.served) && new Set(two.calls.map((c) => c.key)).size === two.calls.length
        && two.calls.filter((c) => c.key.startsWith("reader:rest:D")).length >= 4,
      { calls: two.calls.map((c) => `${c.key}:${c.pages[0]}–${c.pages.at(-1)}`), warnings: two.warnings });

    // One page a call (a page of 300 lines): the rest part reads page 1 again and gets no further — no loop, the rest warned.
    const stuck = await readAll(30, () => 300);
    check("a reader that reads no page past its first: the part and one rest part, then none — pages 2–30 warned",
      eq(stuck.calls.map((c) => `${c.key}:${c.pages.join(",")}`), ["reader:0:1", "reader:rest:D:1"])
        && eq(stuck.warnings, ["reader rest part reader:rest:D read no page past 1 — pages 2–30 stay unread"]), stuck);

    // The cap, on the planner alone: three rest parts that each read three pages more leave page 14 on unplanned.
    const P = (key: string, pages: [number, number], last: number): ReaderPart => ({ key, sourceId: "D", pages, reply: replyTo(last) });
    const slow = [P("reader:0", [1, 30], 5), P("reader:rest:D", [5, 30], 8), P("reader:rest:D:8", [8, 30], 11), P("reader:rest:D:11", [11, 30], 14)];
    const pc = new Map([["D", 30]]), keysOf = (ps: ReaderPart[]) => ps.map((p) => p.key);
    const capped = planRestParts(slow, keysOf(slow), pc);
    check(`at ${READER_RESTS_PER_PART} rest parts per part no more: pages 15–30 warned`,
      capped.rests.length === 0 && capped.warnings.length === 1 && capped.warnings[0].startsWith("reader part reader:rest:D:11 stopped at page 14") && capped.warnings[0].endsWith("pages 15–30 stay unread"), capped);
    const before = planRestParts(slow.slice(0, 3), keysOf(slow.slice(0, 3)), pc), again = planRestParts(slow.slice(0, 3), keysOf(slow.slice(0, 3)), pc);
    check("deterministic in the rows: the same parts plan the same key twice, and nothing once it is there",
      eq(before.rests.map((r) => [r.key, r.pages]), [["reader:rest:D:11", [11, 30]]]) && eq(again, before)
        && planRestParts(slow.slice(0, 3), [...keysOf(slow.slice(0, 3)), "reader:rest:D:11"], pc).rests.length === 0, before);
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamknowio (reader argv): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
