// @suite teamgoals
/**
 * The goal reader on one command line (2026-10-31; the pure half: tests/test-team-goals.ts). agy takes a call's whole
 * prompt as ONE argument, and Linux refuses one of `src/lib/llm/gemini-cli-process.ts › AGY_ARG_MAX_BYTES` or more; a
 * text-heavy upload used to reach 240,000 characters of page text, a prompt prod could never serve. Stub page texts, no
 * database query, no model; statistics only (root rule 12).
 *   §1 the budget's facts: `src/lib/quiz/team-prompts.ts › TEAM_ARGV_MAX_BYTES` is AGY_ARG_MAX_BYTES (its copy), and its
 *      reserve covers what agy and the executor add after the compose with room to spare;
 *   §2 the worst case (`src/lib/quiz/team-goals-io.ts › composeGoals`): two files of 300 dense pages with multi-byte
 *      text, plain and with the format reminder — the real argument (`gemini-cli-agent.ts › agyPromptOf` over
 *      `gemini-cli-payload.ts › toGeminiCliPayload`, the no-shell note repeated as a denied retry does) stays under the
 *      cap and Linux does not refuse it; the first pages in order, filled to within one page, the rest warned by count,
 *      the IO logging the warning;
 *   §3 a lecture deck far below: every page, no warning.
 */
// SECTIONS (grep "^  // §"):
//   §1 the budget's facts · §2 the worst case · §3 a lecture deck

import { GOALS_KEY, GOALS_PRIORITY, type GoalsTaskInput } from "../src/lib/concepts/concept-goals";
import { GROUP } from "../src/lib/concepts/concept-team-dag";
import type { ComposeContext, ComposedCall, RunRecord, TaskRecord } from "../src/lib/concepts/concept-team-types";
import { composeGoals, goalsIO } from "../src/lib/quiz/team-goals-io";
import { TEAM_ARGV_MAX_BYTES, TEAM_ARGV_RESERVE_BYTES } from "../src/lib/quiz/team-prompts";
import { toGeminiCliPayload } from "../src/lib/llm/gemini-cli-payload";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const bytes = (s: string) => Buffer.byteLength(s);

/** A dense textbook page, ~3,400 characters, every line multi-byte (², −, ∑, σ, μ, ö, ß: 2–3 bytes each). */
const DENSE = (n: number) => [
  `Kapitel ${Math.ceil(n / 12)} · Seite ${n}: Schätzen und Testen`,
  ...Array.from({ length: 14 }, (_, i) =>
    `${i + 1}. Die Stichprobenvarianz s² = (1/(n − 1)) · ∑(xᵢ − x̄)² schätzt σ² erwartungstreu; je größer n, desto näher liegt s an σ und x̄ an μ — Größenordnung ±2σ.`),
  "Merke: Die Standardabweichung σ = √σ² hat die Maßeinheit der Messwerte, die Varianz deren Quadrat.",
].join("\n");
const BOOK = "src-lehrbuch", SCRIPT = "src-skript";
const run: RunRecord = { id: "run1", userId: "u", kind: "upload", status: "running", jobId: "run1", periodKey: null, language: "german", subjectMain: "Statistik II", priorityClass: 1, callCap: 41, callCount: 0, input: {} };
const ctx = (over: Partial<ComposeContext> = {}): ComposeContext => ({
  userId: "u", language: "german", now: new Date(0), run, pdf: async () => Buffer.from(""), formatReminder: false, onlyKeys: null, coalesced: null,
  pageTexts: async (_sourceId, pages) => new Map(pages.map((n) => [n, { text: DENSE(n), tableText: "" }])),
  ...over,
});
const task = (input: GoalsTaskInput): TaskRecord<GoalsTaskInput> => ({
  id: "t1", runId: "run1", userId: "u", key: GOALS_KEY, role: "goal_reader", tier: null, groupKey: GROUP.read, priorityClass: 1, priority: GOALS_PRIORITY,
  status: "running", deps: [], attempts: 1, maxAttempts: 3, calls: 0, parkCount: 0, input, output: null, parsed: null, reducedAt: null, laneId: null,
  avoidLoginId: null, servedModel: null, notBefore: null, leadTaskId: null,
});
const texts = (c: ComposedCall) => c.request.contents[0].parts.map((p) => ("text" in p ? p.text : ""));
/** What the compose itself counts: the system instruction and the user text as the payload joins it. */
const composedBytes = (c: ComposedCall) => bytes(c.request.config.systemInstruction) + bytes(texts(c).join("\n\n"));

async function main() {
  // The provider's modules load the database client (never queried here).
  const { AGY_ARG_MAX_BYTES, agyPromptRefusal } = await import("../src/lib/llm/gemini-cli-process");
  const { NO_SHELL_NOTE, agyPromptOf } = await import("../src/lib/llm/gemini-cli-agent");
  /** agy's ONE argument for this call on its worst attempt: a retry after a denied shell tool, the note repeated as the
   *  last part (`src/lib/team/team-exec.ts › withShellNote`). */
  const argvOf = (c: ComposedCall) => {
    const [turn] = c.request.contents;
    const payload = toGeminiCliPayload({ ...c.request, contents: [{ ...turn, parts: [...turn.parts, { text: NO_SHELL_NOTE }] }] });
    if (!payload) throw new Error("not CLI-servable");
    return agyPromptOf(payload);
  };

  // §1 the budget's facts
  console.log("§1 the budget's facts");
  {
    check("TEAM_ARGV_MAX_BYTES is AGY_ARG_MAX_BYTES (the composers carry the value, not the provider's modules)", TEAM_ARGV_MAX_BYTES === AGY_ARG_MAX_BYTES);
    const small = await composeGoals(ctx(), task({ uploadId: "up-1", sources: [{ sourceId: BOOK, pageCount: 2 }] }));
    const added = bytes(argvOf(small)) - composedBytes(small);
    check("the reserve covers the note, the system frame and the repeated note, with 2 KiB to spare",
      added > bytes(NO_SHELL_NOTE) * 2 && added + 2048 <= TEAM_ARGV_RESERVE_BYTES, { added, reserve: TEAM_ARGV_RESERVE_BYTES });
  }

  // §2 the worst case
  console.log("§2 the worst case: a book and a script, 600 dense pages");
  {
    const input: GoalsTaskInput = { uploadId: "up-1", sources: [{ sourceId: BOOK, pageCount: 300, name: "Lehrbuch.pdf" }, { sourceId: SCRIPT, pageCount: 300, name: "Skript.pdf" }] };
    check("the stub pages are multi-byte: a page has more bytes than characters", bytes(DENSE(1)) > DENSE(1).length * 1.05, [bytes(DENSE(1)), DENSE(1).length]);
    for (const [label, over] of [["plain", {}], ["with the format reminder", { formatReminder: true }]] as const) {
      const call = await composeGoals(ctx(over), task(input));
      const argv = argvOf(call);
      const pages = texts(call).flatMap((t) => [...t.matchAll(/<<<PAGE (\d+)>>>/g)].map((m) => Number(m[1])));
      const kept = pages.length;
      check(`${label}: the argument stays under AGY_ARG_MAX_BYTES and Linux does not refuse it`,
        bytes(argv) < AGY_ARG_MAX_BYTES && agyPromptRefusal(argv, "linux") === null, bytes(argv));
      check(`${label}: the first pages of the first file, in order; none of the second`,
        kept > 10 && eq(pages, Array.from({ length: kept }, (_, i) => i + 1)) && texts(call).every((t) => !t.includes("FILE: Skript.pdf")), pages.slice(-3));
      const pageBlock = bytes(texts(call)[1]) + 2;
      check(`${label}: filled to within one page of the budget`,
        TEAM_ARGV_MAX_BYTES - TEAM_ARGV_RESERVE_BYTES - composedBytes(call) < pageBlock + 64, { room: TEAM_ARGV_MAX_BYTES - TEAM_ARGV_RESERVE_BYTES - composedBytes(call), pageBlock });
      check(`${label}: the pages left out are warned by count (the rest of the book, the whole script)`,
        eq(call.warnings, [`${600 - kept} page(s) left out: the call stays under ${TEAM_ARGV_MAX_BYTES} bytes, one command line`]), call.warnings);
      if (label === "with the format reminder") check("the format reminder stays the last part", texts(call).at(-1)!.includes("SUMMARY") && !texts(call).at(-1)!.includes("<<<PAGE"));
    }
    const logged: string[] = [];
    const warn = console.warn;
    console.warn = (...a: unknown[]) => { logged.push(a.join(" ")); };
    const viaIO = await goalsIO.compose(ctx(), task(input));
    console.warn = warn;
    check("the IO sends the same call without its warnings and logs them",
      !("warnings" in viaIO) && eq(viaIO.request, (await composeGoals(ctx(), task(input))).request) && logged.length === 1 && logged[0].startsWith("[team] goals up-1: ") && logged[0].includes("page(s) left out"), logged);
  }

  // §3 a lecture deck
  console.log("§3 a lecture deck far below the cap");
  {
    const deck = await composeGoals(ctx(), task({ uploadId: "up-2", sources: [{ sourceId: BOOK, pageCount: 24 }] }));
    check("every page, no warning, far under the cap",
      texts(deck).length === 25 && deck.warnings.length === 0 && bytes(argvOf(deck)) < AGY_ARG_MAX_BYTES, { parts: texts(deck).length, warnings: deck.warnings });
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nteamgoals (argv): all checks passed");
}

main().catch((err) => { console.error(err); process.exit(1); });
